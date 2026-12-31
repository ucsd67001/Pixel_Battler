// Firebase の Cloud Functions の入り口。窓口（/api/◯◯）ごとの中身は routes/ にある。
// Hosting の書き換え（firebase.json）で、同じドメインの /api/** がここに来る。
// ここでするのは、ログインを確かめて、届いた中身（JSON）を読み、窓口に渡すことだけ。
// 写真から作れるのは、Google でログインした人だれでも（2026-11-22 から。それまでは家族だけ）。回数の上限は store.ts。
// ⚠️ 鍵（OPENAI_API_KEY）と、家族のアドレス（ALLOWED_EMAILS）は Secret Manager に置く。リポジトリには書かない。

import { onRequest } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import { getAuth } from 'firebase-admin/auth';
import { errText } from '../../server/common';
import { garageLimit } from '../../server/garage';
import { no, ok, send, type Route } from './route';
import { endBattle, startBattle } from './routes/battle';
import { analyzeRobot, createItem } from './routes/make';
import { ranking, setNickname, someRobot } from './routes/others';
import { addRobot, equipItem, fixRobotText, garageInfo, winStory } from './routes/robots';

const OPENAI_API_KEY = defineSecret('OPENAI_API_KEY');
const ALLOWED_EMAILS = defineSecret('ALLOWED_EMAILS'); // カンマ区切り
const HIDDEN_RULE = defineSecret('HIDDEN_RULE'); // 開発者だけが知る決まり。中身はリポジトリに書かない
const MODEL = process.env.GAME_MODEL || 'gpt-6-luna';

/** 窓口の表（/api/ のあとの名前 → 中身）。どれも POST で、ログインが要る */
const ROUTES: Record<string, Route> = {
  analyze: analyzeRobot, // 写真を読ませて、ロボの設計図をもらう
  items: createItem, // 写真からアイテムを作って、置き場に入れる
  robots: addRobot, // ロボをガレージに入れる
  'robots/fix': fixRobotText, // ロボの文を直す
  'robots/equip': equipItem, // アイテムを持たせる・外す
  'robots/win': winStory, // ストーリーの勝ち（経験値と進み具合）
  garage: garageInfo, // ガレージの上限
  rival: someRobot, // だれかのロボ（コンピュータと対戦の敵）
  'battle/start': startBattle, // 戦績の整理券
  'battle/end': endBattle, // 戦績を数える
  profile: setNickname, // ニックネーム
  ranking, // ランキング
};

function isFamily(email: string | undefined) {
  if (!email) return false;
  const list = ALLOWED_EMAILS.value()
    .split(/[,\s]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(email.toLowerCase());
}

// ログインを確かめる。印（ID トークン）が無い・おかしいときは null
async function verify(authorization: string | undefined) {
  const token = (authorization ?? '').replace(/^Bearer\s+/i, '');
  return token ? getAuth().verifyIdToken(token).catch(() => null) : null;
}

// ほかの場所の画面から呼ばれてよい場所（CORS。2026-12-01、デプロイナウのコンテストのため）。
// pixelbattler.web.app の画面は同じ場所なので、ここに入れなくてよい。
// 呼べても、ログインの印（ID トークン）が無ければ何もできない。ログインできる場所は Firebase の「承認済みドメイン」が決める
const CROSS_ORIGINS = [
  /^https:\/\/[a-z0-9-]+\.lolipop-now\.app$/, // ロリポップ！デプロイナウ（npm run build:deploynow で作った画面）
  /^http:\/\/localhost:\d+$/, // 手元で、デプロイナウ用の画面を試すとき
];

export const api = onRequest(
  {
    region: 'asia-northeast1',
    cors: CROSS_ORIGINS,
    secrets: [OPENAI_API_KEY, ALLOWED_EMAILS, HIDDEN_RULE],
    timeoutSeconds: 120,
    memory: '512MiB',
    maxInstances: 3,
  },
  async (req, res) => {
    // 様子を聞く窓口だけは、ログインなしで答える
    if (req.path.endsWith('/health')) return send(res, ok({ ai: true, model: MODEL, auth: true }));
    const name = Object.keys(ROUTES).find((k) => req.path.endsWith(`/${k}`));
    if (!name) return send(res, no(404, 'not found'));
    if (req.method !== 'POST') return send(res, no(405, 'POST only'));

    // ログインを確かめる（メールアドレスの確認が済んだ Google アカウントなら、だれでも）
    const user = await verify(req.get('authorization'));
    if (!user) return send(res, no(401, 'login required'));
    if (!user.email_verified) return send(res, no(403, 'not allowed'));

    let body: unknown;
    try {
      body = (typeof req.body === 'string' ? JSON.parse(req.body) : req.body) ?? {};
    } catch {
      return send(res, no(400, 'bad json'));
    }
    const family = isFamily(user.email);
    const ai = { apiKey: OPENAI_API_KEY.value(), model: MODEL };
    try {
      send(res, await ROUTES[name]({ uid: user.uid, family, limit: garageLimit(family), body, ai, hiddenRule: HIDDEN_RULE.value() }));
    } catch (e) {
      send(res, no(500, errText(e)));
    }
  },
);
