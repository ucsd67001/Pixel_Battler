// ガレージのロボの窓口：入れる・上限を聞く・文を直す・アイテムを持たせる・ストーリーの勝ちで育てる

import { FieldValue, type DocumentReference } from 'firebase-admin/firestore';
import { cacheKey, refreshText } from '../../../server/analyze';
import type { AiOptions } from '../../../server/common';
import { makeRobot, readEquipInput, readRobotInput, readWinInput } from '../../../server/garage';
import { needsTextFix, specHardKanji, withFixedText } from '../../../src/game/kanji';
import { storyWin } from '../../../src/game/level';
import { readStory } from '../../../src/game/progress';
import { MIN_BATTLE_MS } from '../../../src/game/record';
import { isHash, sanitizeSpec } from '../../../src/game/spec';
import type { Character, CharacterSpec } from '../../../src/game/types';
import { db, items, robotCache, robots, userDoc } from '../store';
import { no, ok, type Route } from '../route';

/** その人のガレージに何体まで入るか（画面の「◯ / ◯体」と、いっぱいかどうかのため） */
export const garageInfo: Route = async ({ limit }) => ok({ limit });

/** ロボをクラウドのガレージに入れる。数字はサーバーが計算する（server/garage.ts） */
export const addRobot: Route = async ({ uid, limit, body }) => {
  const inp = readRobotInput(body);
  if (!inp) return no(400, 'bad robot');
  const cached = (await robotCache.get(cacheKey(inp.hash)).catch(() => null)) as CharacterSpec | null;
  const ref = robots(uid).doc(inp.hash);
  // 同じ写真のロボがもういれば、それを返す。いなければ、上限より少ないときだけ入れる
  const out = await db.runTransaction(async (tx) => {
    const cur = await tx.get(ref);
    if (cur.exists) return cur.data();
    const n = (await tx.get(robots(uid).select().limit(limit))).size;
    if (n >= limit) return 'full' as const;
    const robot = makeRobot(inp, cached);
    tx.set(ref, robot);
    return robot;
  });
  return out === 'full' ? no(409, 'garage full', { limit }) : ok({ robot: out });
};

/**
 * ガレージのロボの文を、いまの決まりに合わせて書き直して、しまい直す（一体につき一度だけ。強さ・見た目は変えない）。
 * 素手で戦う文になっていない（2026-11-23 より前）・習わない漢字が残っている、のどちらか
 */
export async function fixRobot(ref: DocumentReference, robot: Character, ai: AiOptions): Promise<Character> {
  if (!needsTextFix(robot)) return robot;
  const spec = await refreshText(sanitizeSpec(robot.spec), ai);
  const fixed = withFixedText(robot, spec);
  await ref.update({ spec: fixed.spec, skill: fixed.skill, textFixedAt: fixed.textFixedAt });
  // 同じ写真の取り置き（設計図の控え）も、同じロボのものなら直しておく（次に同じ写真を読んだときのため）
  const key = cacheKey(robot.seed);
  const cached = (await robotCache.get(key).catch(() => null)) as CharacterSpec | null;
  if (cached) {
    const c = sanitizeSpec(cached);
    if (c.name === robot.spec.name && (!c.bare || specHardKanji(c).length))
      await robotCache.set(key, { ...c, ...fixed.spec, look: undefined, bonus: c.bonus } as CharacterSpec).catch(() => undefined);
  }
  console.log(`[fix] ${robot.spec.name}：${robot.skill.name}／${robot.spec.ultimate.name} → ${fixed.skill.name}／${fixed.spec.ultimate.name}（習わない字：${specHardKanji(fixed.spec).join('') || 'なし'}）`);
  return fixed;
}

/**
 * ガレージのロボの文から、小学校で習わない漢字を取りのぞく。
 * 漢字の決まりを入れる前（2026-11-22 の昼）に作ったロボのため。回数の上限には数えない
 */
export const fixRobotText: Route = async ({ uid, body, ai }) => {
  const hash = String(body?.hash ?? '');
  if (!isHash(hash)) return no(400, 'bad hash');
  const ref = robots(uid).doc(hash);
  const snap = await ref.get();
  if (!snap.exists) return no(404, 'not found');
  return ok({ robot: await fixRobot(ref, snap.data() as Character, ai) });
};

/**
 * ガレージのロボに、アイテムを一つ持たせる・外す（2026-11-26。docs/ITEMS.md の段階4）
 *   ・持たせるアイテムは、その人のアイテムの置き場にあるものだけ。一つのアイテムを何体にでも持たせられる
 *   ・ロボに書くのは、アイテムの写真の印（itemSeed）だけ。強さは、バトルのときに置き場のアイテムから決める
 */
export const equipItem: Route = async ({ uid, body }) => {
  const inp = readEquipInput(body);
  if (!inp) return no(400, 'bad equip');
  const ref = robots(uid).doc(inp.hash);
  const out = await db.runTransaction(async (tx) => {
    const [robot, item] = await Promise.all([tx.get(ref), inp.item ? tx.get(items(uid).doc(inp.item)) : Promise.resolve(null)]);
    if (!robot.exists) return 'missing' as const;
    if (item && !item.exists) return 'no item' as const;
    tx.update(ref, { itemSeed: inp.item ?? FieldValue.delete() });
    return 'ok' as const;
  });
  if (out === 'missing') return no(404, 'not found');
  if (out === 'no item') return no(404, 'no item');
  return ok({ item: inp.item }); // ガレージの一覧は onSnapshot で新しくなる
};

/**
 * ストーリーで勝ったロボに、経験値を足す（勝ったロボだけ。負けても減らない）。
 * 前の勝ちから MIN_BATTLE_MS（20秒）より短い知らせは数えない（users/{uid} の lastWinAt。画面からは書けない場所）。
 * ストーリーの進み具合（users/{uid} の story）も、ここで進める。開いていない章・とばした敵の勝ちは数えない
 */
export const winStory: Route = async ({ uid, body }) => {
  const inp = readWinInput(body);
  if (!inp) return no(400, 'bad win');
  const ref = robots(uid).doc(inp.hash);
  const userRef = userDoc(uid);
  const out = await db.runTransaction(async (tx) => {
    const [snap, me] = await Promise.all([tx.get(ref), tx.get(userRef)]);
    if (!snap.exists) return 'missing' as const;
    const now = Date.now();
    const last = Number(me.data()?.lastWinAt ?? 0);
    const robot = snap.data() as Character;
    const story = readStory(me.data()?.story);
    // もらえる経験値は、章（敵のレベル）・何体目か（ボスは2倍）・ロボのレベルから、ここで決める（level.ts の storyWin）
    const w = storyWin(robot, story, inp.chapter, inp.slot, now - last < MIN_BATTLE_MS);
    if (!w.counted) return w;
    const next = w.story;
    tx.update(ref, { exp: w.exp, level: w.level, 'record.story.win': FieldValue.increment(1) });
    tx.set(
      userRef,
      {
        lastWinAt: now,
        story: next,
        stats: { story: { win: FieldValue.increment(1) } }, // 戦績（2026-11-25 から数える）
        // 進み具合が先へ進んだ時刻（ランキングで、同じ進みなら先に着いた人が上。2026-11-25 から）
        ...(next.cleared !== story.cleared || next.run?.next !== story.run?.next ? { storyAt: now } : {}),
      },
      { merge: true },
    );
    return w;
  });
  return out === 'missing' ? no(404, 'not found') : ok(out);
};
