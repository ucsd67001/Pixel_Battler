// 戦績の窓口（2026-11-25 から。決まりは src/game/record.ts）：バトルの初めに整理券をわたし、終わったら結果を数える

import { FieldValue } from 'firebase-admin/firestore';
import { DAILY_RECORDS, isMode, isResult, jstDay, MIN_BATTLE_MS, ROOM_STALE_MS, TICKET_LIFE_MS } from '../../../src/game/record';
import { isHash } from '../../../src/game/spec';
import { db, robots, room, tickets, userDoc } from '../store';
import { no, ok, type Route } from '../route';

const TICKET_ID = /^[A-Za-z0-9_-]{10,200}$/;

/**
 * バトルを始めるときに、整理券を一枚もらう（コンピュータと対戦・ふたりで対戦）。
 * ふたりで対戦は、部屋（rooms/main）にいまあるバトルに、その人とそのロボが入っているときだけ。
 * 整理券の名前は「人＋バトル」なので、一つのバトルで一枚だけ。バトルが始まって1分をすぎたら、もうもらえない。
 * コンピュータと対戦の整理券は、一人一枚（2026-11-25。新しいバトルを始めると、前の整理券は消える）。
 * 何枚も同時にもらって、20秒後にまとめて勝ちを数える、ができないように（勝ちを数えられるのは、20秒に1回まで）
 */
export const startBattle: Route = async ({ uid, body }) => {
  const mode = body?.mode;
  const hash = String(body?.hash ?? '');
  // 合体したロボのときは、合体の相手の写真の印（2026-11-29。docs/FUSION.md）
  const partner = body?.partner == null ? '' : String(body.partner);
  if (!isMode(mode) || !isHash(hash) || (partner && (!isHash(partner) || partner === hash))) return no(400, 'bad battle');
  // 合体の相手も、その人のガレージにいるロボか（いなければ、そのバトルは数えない）
  if (partner && !(await robots(uid).doc(partner).get()).exists) return ok({ ticket: null });
  const now = Date.now();
  if (mode === 'cpu') {
    const ref = tickets.doc(`${uid}_cpu`);
    await ref.set({ uid, mode, hash, at: now });
    return ok({ ticket: ref.id });
  }
  const bid = String(body?.battle ?? '');
  if (!/^[a-z0-9]{4,40}$/.test(bid)) return no(400, 'bad battle');
  const b = (await room().get()).data()?.battle;
  const opp = Array.isArray(b?.p) ? b.p.find((u: unknown) => u !== uid) : undefined;
  // 相手も、ほんとうに部屋にいる人か（部屋にいる人の札は、本人しか書けない。firestore.rules）。
  // バトルは画面が書くので、でたらめな相手の名前でバトルを書いて勝ちを作る、ができないように（2026-11-25）
  const oppSeen =
    typeof opp === 'string' && opp
      ? Number((await room().collection('players').doc(opp).get()).data()?.seen ?? 0)
      : 0;
  const inRoom =
    b && b.id === bid && Array.isArray(b.p) && b.p.length === 2 && b.p.includes(uid) && b.p[0] !== b.p[1] &&
    b.chars?.[uid]?.seed === hash && String(b.chars?.[uid]?.partner?.seed ?? '') === partner &&
    now - Number(b.at) < 60_000 && now - oppSeen < ROOM_STALE_MS;
  if (!inRoom) return ok({ ticket: null });
  const id = `${uid}_${bid}`;
  const ref = tickets.doc(id);
  const made = await ref.create({ uid, mode, hash, at: now }).then(
    () => true,
    () => false, // もうある（同じバトルで二枚目）
  );
  return ok({ ticket: made ? id : null });
};

/**
 * バトルが終わったら、整理券と結果を受け取って数える（整理券は消す＝一回だけ）。
 * 短すぎるバトル・古すぎる整理券・一日の上限をこえた分は、数えない
 */
export const endBattle: Route = async ({ uid, body }) => {
  const id = String(body?.ticket ?? '');
  const result = body?.result;
  if (!TICKET_ID.test(id) || !isResult(result)) return no(400, 'bad result');
  const ref = tickets.doc(id);
  const userRef = userDoc(uid);
  const counted = await db.runTransaction(async (tx) => {
    const t = await tx.get(ref);
    const d = t.data();
    if (!t.exists || !d || d.uid !== uid || !isMode(d.mode) || !isHash(String(d.hash))) return false;
    const robotRef = robots(uid).doc(String(d.hash));
    const [me, robot] = await Promise.all([tx.get(userRef), tx.get(robotRef)]);
    const now = Date.now();
    const age = now - Number(d.at);
    const day = jstDay(now);
    const n = me.data()?.recDay === day ? Number(me.data()?.recCount ?? 0) : 0;
    tx.delete(ref);
    if (!(age >= MIN_BATTLE_MS && age <= TICKET_LIFE_MS) || n >= DAILY_RECORDS) return false;
    tx.set(userRef, { stats: { [d.mode]: { [result]: FieldValue.increment(1) } }, recDay: day, recCount: n + 1 }, { merge: true });
    if (robot.exists) tx.update(robotRef, { [`record.${d.mode}.${result}`]: FieldValue.increment(1) });
    return true;
  });
  return ok({ counted });
};
