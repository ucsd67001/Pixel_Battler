// 写真から作る窓口：ロボの設計図（/api/analyze）と、アイテム（/api/items）。
// 作れる回数は、ロボとアイテムを合わせて数える（store.ts の countUp）。取っておいた設計図があれば、回数に数えない

import type { CollectionReference } from 'firebase-admin/firestore';
import { analyzeImage, cacheKey } from '../../../server/analyze';
import { itemCacheKey, makeItem, readItemInput } from '../../../server/items';
import { isHash } from '../../../src/game/spec';
import type { Item } from '../../../src/game/items';
import { countUp, dailyLimit, db, itemCache, items, robotCache, robots } from '../store';
import { no, ok, type Reply, type Route } from '../route';

/** その置き場が、もういっぱいか（上限を超えて数えない） */
const isFull = async (col: CollectionReference, limit: number) => (await col.select().limit(limit).get()).size >= limit;

/** 今日の分を一回使う。使い切っていたら、ことわる答えを返す */
async function useOne(uid: string, family: boolean): Promise<Reply | null> {
  const r = await countUp(uid, family);
  return r === 'ok' ? null : no(429, r === 'all' ? 'everyone limit' : 'daily limit', { limit: dailyLimit(family) });
}

/** 写真を AI に読ませて、ロボの設計図を返す（ガレージに入れるのは /api/robots） */
export const analyzeRobot: Route = async ({ uid, family, limit, body, ai, hiddenRule }) => {
  const image = String(body?.image ?? '');
  const hash = String(body?.hash ?? '');
  const hit = isHash(hash) ? await robotCache.get(cacheKey(hash)).catch(() => null) : null;
  if (!hit) {
    // ガレージがいっぱいなら、AI に読ませる前に止める（作っても入れられないため）
    if (await isFull(robots(uid), limit)) return no(409, 'garage full', { limit });
    const refused = await useOne(uid, family);
    if (refused) return refused;
  }
  const result = await analyzeImage(image, hash, { ...ai, cache: robotCache, hiddenRule });
  console.log(`[analyze] ${result.spec.motif} → ${result.spec.name}（${result.model}）`);
  return ok(result);
};

/**
 * 写真からアイテムを作って、アイテムの置き場に入れる（2026-11-25。docs/ITEMS.md の段階2）
 *   ・同じ写真のアイテムがもうあれば、それを返す（回数に数えない）
 *   ・置き場の上限はガレージと同じ（30個、家族は100個）
 *   ・強さ（総合力とランク）は、写真の印から決める（src/game/items.ts の itemPower）
 */
export const createItem: Route = async ({ uid, family, limit, body, ai }) => {
  const inp = readItemInput(body);
  if (!inp) return no(400, 'bad item');
  const ref = items(uid).doc(inp.hash);
  const have = await ref.get();
  if (have.exists) return ok({ item: have.data(), again: true });
  if (await isFull(items(uid), limit)) return no(409, 'items full', { limit });
  if (!(await itemCache.get(itemCacheKey(inp.hash)).catch(() => null))) {
    const refused = await useOne(uid, family);
    if (refused) return refused;
  }
  const made = await makeItem(inp, { ...ai, cache: itemCache });
  const out = await db.runTransaction(async (tx) => {
    const cur = await tx.get(ref);
    if (cur.exists) return cur.data() as Item;
    const n = (await tx.get(items(uid).select().limit(limit))).size;
    if (n >= limit) return 'full' as const;
    tx.set(ref, made);
    return made;
  });
  return out === 'full' ? no(409, 'items full', { limit }) : ok({ item: out });
};
