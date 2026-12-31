// みんなのロボ・みんなの戦績を使う窓口：だれかのロボ（コンピュータと対戦の敵）・ランキング・ニックネーム

import { FieldValue, type DocumentReference } from 'firebase-admin/firestore';
import { toRival, toRivalItem } from '../../../server/rival';
import { expOf, growthOf } from '../../../src/game/level';
import { checkNickname, readNickname } from '../../../src/game/profile';
import { readStory } from '../../../src/game/progress';
import { buildRanking, type RawPlayer, type RawRobot } from '../../../src/game/ranking';
import { readRecord } from '../../../src/game/record';
import { isHash } from '../../../src/game/spec';
import type { Character } from '../../../src/game/types';
import { db, userDoc } from '../store';
import { no, ok, type Route } from '../route';
import { fixRobot } from './robots';

// みんなのガレージのロボの一覧（場所だけ）。毎回数えると読む回数が増えるので、10分ごとに読み直す
let rivalPool: { at: number; refs: DocumentReference[] } | null = null;
async function rivalRefs() {
  if (!rivalPool || Date.now() - rivalPool.at > 10 * 60 * 1000) {
    const snap = await db.collectionGroup('robots').select().get();
    rivalPool = { at: Date.now(), refs: snap.docs.map((d) => d.ref) };
  }
  return rivalPool.refs;
}

/** ほかの人のロボを一体、コンピュータの敵として返す（自分のロボは出さない。写真と持ち主は送らない） */
export const someRobot: Route = async ({ uid, ai }) => {
  const refs = (await rivalRefs()).filter((r) => r.parent.parent?.id !== uid);
  // 習わない漢字が残っているロボは出さないので、何体か試す
  for (let i = 0; i < 4 && refs.length; i++) {
    const snap = await refs[Math.floor(Math.random() * refs.length)].get();
    if (!snap.exists) continue;
    // 前に作ったロボは、出す前に文を直す（持ち主のガレージも直る。直せなくても、そのまま出す）
    const data = await fixRobot(snap.ref, snap.data() as Character, ai).catch(() => snap.data() as Character);
    const robot = toRival(data);
    if (robot) {
      // 持たせているアイテムも、いっしょに出す（置き場から消えていれば、素手）
      const seed = typeof data.itemSeed === 'string' ? data.itemSeed : '';
      if (isHash(seed)) {
        const it = await snap.ref.parent.parent!.collection('items').doc(seed).get().catch(() => null);
        const item = it?.exists ? toRivalItem(it.data()) : null;
        if (item) robot.item = item;
      }
      return ok({ robot });
    }
  }
  return ok({ robot: null });
};

// ── ランキングのもとのデータ（2026-11-25。並べ方は src/game/ranking.ts） ──
//   ・プレイヤー：ニックネームを決めた人（users の nickname）を全部読む（人数が少ないので）
//   ・ロボ：みんなのガレージから、レベル・コンピュータの勝ち・ふたりで対戦の勝ちの多いロボを、それぞれ上から読む
//     （robots のコレクショングループの並びの索引が要る。firestore.indexes.json）。写真（thumb）は読まない
//   ・読む回数をへらすため、1分のあいだは同じものを使う（見る人ごとの「自分の行」は、毎回つけ直す）
const RANKING_TTL = 60 * 1000;
const ROBOT_FETCH = 60;
let rankingRaw: { at: number; players: RawPlayer[]; robots: RawRobot[] } | null = null;
async function loadRankingRaw() {
  if (rankingRaw && Date.now() - rankingRaw.at < RANKING_TTL) return rankingRaw;
  const users = await db.collection('users').where('nickname', '>', '').get();
  const players: RawPlayer[] = users.docs.map((d) => {
    const u = d.data();
    const rec = readRecord(u.stats);
    const story = readStory(u.story);
    return {
      uid: d.id,
      nickname: readNickname(u.nickname),
      cpuWins: rec.cpu.win,
      roomWins: rec.room.win,
      cleared: story.cleared,
      next: story.run?.next ?? 0,
      storyAt: Number(u.storyAt) || 0,
    };
  });
  const fields = ['seed', 'spec', 'rank', 'level', 'exp', 'record', 'stats'];
  const top = (field: string) => db.collectionGroup('robots').orderBy(field, 'desc').limit(ROBOT_FETCH).select(...fields).get();
  const snaps = await Promise.all([top('level'), top('record.cpu.win'), top('record.room.win')]);
  const seen = new Set<string>();
  const robots: RawRobot[] = [];
  for (const d of snaps.flatMap((s) => s.docs)) {
    if (seen.has(d.ref.path)) continue;
    seen.add(d.ref.path);
    const uid = d.ref.parent.parent?.id;
    const data = d.data() as Character;
    const shown = toRival(data); // 写真に写っていたもの・特別な写真のしるしを消した設計図（習わない漢字が残るロボは出さない）
    if (!uid || !shown) continue;
    const rec = readRecord(data.record);
    const g = growthOf(expOf(data));
    robots.push({
      uid,
      key: d.ref.path,
      name: shown.spec.name,
      element: shown.spec.element,
      rank: shown.rank,
      level: g.level,
      exp: g.exp,
      cpuWins: rec.cpu.win,
      roomWins: rec.room.win,
      spec: shown.spec,
    });
  }
  rankingRaw = { at: Date.now(), players, robots };
  return rankingRaw;
}

/** ランキング（プレイヤーとロボ、3つずつ）。自分のニックネームと順位もつける */
export const ranking: Route = async ({ uid }) => {
  const raw = await loadRankingRaw();
  const data = buildRanking(raw.players, raw.robots, uid, raw.at);
  // ニックネームを決めていない人の「自分のニックネーム」は空のまま（ランキングに出ていないことを、画面で伝える）
  if (!data.me.nickname) {
    const mine = await userDoc(uid).get();
    data.me.nickname = readNickname(mine.data()?.nickname);
  }
  return ok(data);
};

/** ニックネームを決める・変える（空にすると消す）。確かめ方は src/game/profile.ts */
export const setNickname: Route = async ({ uid, body }) => {
  const r = checkNickname(body?.nickname);
  if (!r.ok) return no(400, 'bad nickname', { reason: r.reason });
  await userDoc(uid).set({ nickname: r.nickname || FieldValue.delete(), nicknameAt: Date.now() }, { merge: true });
  return ok({ nickname: r.nickname });
};
