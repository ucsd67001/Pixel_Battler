// Firestore のどこに何があるか・設計図の取り置き・写真から作れる回数（窓口＝routes/ が使う）

import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import type { Cache } from '../../server/common';
import type { ItemSpec } from '../../src/game/items';
import type { CharacterSpec } from '../../src/game/types';
import { jstDay } from '../../src/game/record';

initializeApp();
export const db = getFirestore();
db.settings({ ignoreUndefinedProperties: true }); // 写真の無いロボ（thumb が無い）も、そのまま入れる

/** その人の記録（ストーリーの進み具合・戦績・ニックネームなど） */
export const userDoc = (uid: string) => db.collection('users').doc(uid);
/** ガレージ（users/{uid}/robots/{写真の印}） */
export const robots = (uid: string) => userDoc(uid).collection('robots');
/** アイテムの置き場（users/{uid}/items/{写真の印}）。入れるのはサーバーだけ。見る・消すのは本人（firestore.rules） */
export const items = (uid: string) => userDoc(uid).collection('items');
/**
 * 戦績の整理券（tickets/{id}）。画面からは読めない・書けない（firestore.rules の「ほかは全部だめ」）。
 * 結果を受け取ったら消す（同じ整理券は一回だけ）。結果が届かなかった整理券は残る（いまは量が少ないので、そのまま）
 */
export const tickets = db.collection('tickets');
/** ふたりで対戦の部屋（いまは一つだけ） */
export const room = () => db.collection('rooms').doc('main');

// 設計図の取り置き（specs）。ロボとアイテムは、名前（cacheKey・itemCacheKey）で分ける
const specs = <T extends object>(): Cache<T> => ({
  async get(key) {
    const d = await db.collection('specs').doc(key).get();
    return d.exists ? d.data()?.spec ?? null : null;
  },
  async set(key, spec) {
    await db.collection('specs').doc(key).set({ spec, createdAt: FieldValue.serverTimestamp() });
  },
});
export const robotCache = specs<CharacterSpec>();
export const itemCache = specs<ItemSpec>();

// ── 写真から作れる回数（料金の歯止め。ロボとアイテムを合わせて、日本時間の一日ごと） ──
const FAMILY_DAILY = 30; // 家族は一人一日
const GUEST_DAILY = 10; // 家族以外は一人一日
const GUEST_TOTAL_DAILY = 200; // 家族以外の全員を合わせて一日
export const dailyLimit = (family: boolean) => (family ? FAMILY_DAILY : GUEST_DAILY);

/** 一回分を数える。ok／mine＝その人の分を使い切った／all＝家族以外の全員の分を使い切った */
export async function countUp(uid: string, family: boolean): Promise<'ok' | 'mine' | 'all'> {
  const day = jstDay();
  const ref = db.collection('usage').doc(`${uid}_${day}`);
  const allRef = db.collection('usage').doc(`_guests_${day}`);
  return db.runTransaction(async (tx) => {
    const n = ((await tx.get(ref)).data()?.count as number | undefined) ?? 0;
    const all = family ? 0 : (((await tx.get(allRef)).data()?.count as number | undefined) ?? 0);
    if (n >= dailyLimit(family)) return 'mine';
    if (!family && all >= GUEST_TOTAL_DAILY) return 'all';
    tx.set(ref, { count: n + 1, day }, { merge: true });
    if (!family) tx.set(allRef, { count: all + 1, day }, { merge: true });
    return 'ok';
  });
}
