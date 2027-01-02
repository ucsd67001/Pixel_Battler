// ガレージ（作ったロボの置き場）。どの画面もここから読む。
//   ・ログインしているとき：クラウド（Firestore の users/{uid}/robots/{写真の印}）。ほかのスマホでも同じガレージ。
//     入れるのはサーバー（/api/robots。30体まで、家族は100体まで・数字はサーバーが計算する）。見る・消すのは画面から（本人だけ）
//   ・ログインしていないとき：このスマホの中（storage.ts）
//   ・ログインしたとき、このスマホの中にあるロボを、一度だけクラウドへ移す（移せたものは、このスマホから消す）
//   ・手元（npm run dev）では、いつもこのスマホの中に入れる（/api/robots が無いため）

import { useEffect, useRef, useState } from 'react';
import { collection, deleteDoc, doc, onSnapshot, orderBy, query } from 'firebase/firestore';
import type { Character } from './types';
import { deleteCharacter, findBySeed, garageFullMsg, GARAGE_LIMIT, loadHangar, saveCharacter, updateCharacter } from './storage';
import { needsTextFix, withFixedText } from './kanji';
import { sanitizeSpec } from './spec';
import { storyWin, type WinResult } from './level';
import { addLocalResult, loadLocalStory, saveLocalStory } from './player';
import { CLOUD, currentUser, firestore, useCloudUser } from '../lib/firebase';
import { postApi } from '../lib/api';
import { patchFeed, useFeed } from '../lib/feed';

export class GarageFullError extends Error {
  constructor(limit: number = GARAGE_LIMIT) {
    super(garageFullMsg(limit));
  }
}

// クラウドのガレージに何体まで入るか（家族は100体、ほかは30体）。サーバーに一度だけ聞く
// アイテムの置き場の上限も、同じ数（src/game/itemBox.ts）
const limits = new Map<string, Promise<number>>();
function cloudLimit(uid: string): Promise<number> {
  let p = limits.get(uid);
  if (!p) {
    p = (async () => {
      const r = await postApi('/api/garage', undefined, { needLogin: true });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return Number((await r.json()).limit) || GARAGE_LIMIT;
    })();
    p.catch(() => limits.delete(uid)); // 聞けなかったら、次にまた聞く
    limits.set(uid, p);
  }
  return p;
}

/** クラウドのガレージ（とアイテムの置き場）の上限。聞き終わるまでと、クラウドを使わないときは、ふつうの30 */
export function useCloudLimit(uid: string | null): number {
  const [max, setMax] = useState(GARAGE_LIMIT);
  useEffect(() => {
    setMax(GARAGE_LIMIT);
    if (!uid) return;
    let off = false;
    cloudLimit(uid)
      .then((n) => !off && setMax(n))
      .catch((e) => console.warn('[garage] limit', e));
    return () => {
      off = true;
    };
  }, [uid]);
  return max;
}

// サーバーに、ロボをクラウドのガレージへ入れてもらう。返ってくるのは、サーバーが組み立て直したロボ
async function postRobot(c: Character): Promise<Character | 'full'> {
  const r = await postApi(
    '/api/robots',
    { hash: c.seed, thumb: c.thumb, spec: c.spec, source: c.source, createdAt: c.createdAt },
    { needLogin: true },
  );
  if (r.status === 409) return 'full';
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return (await r.json()).robot as Character;
}

// このスマホの中のロボを、クラウドへ移す（新しいものから。いっぱいになったら、残りはこのスマホに残す）
const moving = new Set<string>();
async function moveLocal(uid: string, have: Set<string>) {
  if (moving.has(uid)) return;
  moving.add(uid);
  try {
    let full = false;
    for (const c of loadHangar()) {
      if (!have.has(c.seed)) {
        if (full) continue;
        const r = await postRobot(c);
        if (r === 'full') {
          full = true;
          continue;
        }
        have.add(c.seed);
      }
      deleteCharacter(c.id);
    }
  } catch (e) {
    console.warn('[garage] move', e); // つながらなければ、次にひらいたときに、また移す
  } finally {
    moving.delete(uid);
  }
}

// 前に作ったロボ（漢字の決まりを入れる前のもの）の文から、小学校で習わない漢字を取りのぞく。一体ずつ、一度だけ。
//   ・クラウド：サーバー（/api/robots/fix）が書き直して、ガレージに入れ直す。一覧は onSnapshot で新しくなる
//   ・手元（npm run dev）：/api/fix-text で書き直して、このスマホの中に入れ直す
//   ・本番でログインしていないときは、しない（ログインしてクラウドへ移ったあとで直す）
const fixing = new Set<string>();
async function fixTexts(list: Character[], cloud: boolean, changed: () => void) {
  for (const c of list) {
    if (!needsTextFix(c) || fixing.has(c.seed)) continue;
    fixing.add(c.seed);
    try {
      if (cloud) {
        const r = await postApi('/api/robots/fix', { hash: c.seed }, { needLogin: true });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
      } else {
        const r = await postApi('/api/fix-text', { spec: c.spec });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        updateCharacter(withFixedText(c, sanitizeSpec((await r.json()).spec)));
        changed();
      }
    } catch (e) {
      console.warn('[garage] fix', e); // つながらなければ、次にひらいたときに、また試す
    }
  }
}

export interface Garage {
  list: Character[];
  ready: boolean; // 一覧を読み終えたか
  cloud: boolean; // クラウドのガレージを使っているか
  left: number; // クラウドがいっぱいで、このスマホに残っているロボの数
  limit: number; // 何体まで入るか（クラウドは、家族だけ100体。ほかは30体）
  full: boolean;
  find(seed: string): Character | undefined;
  add(c: Character): Promise<Character>;
  remove(c: Character): Promise<void>;
  // アイテムを持たせる・外す（2026-11-26。item＝アイテムの写真の印、null で外す。クラウドではサーバーが書く）
  equip(c: Character, item: string | null): Promise<void>;
  // ストーリーで勝ったロボに、経験値を足す（2026-11-23。クラウドではサーバーが書く。chapter＝何章・slot＝何体目（0〜4））
  win(c: Character, chapter: number, slot: number): Promise<WinResult>;
}

/** 持たせているアイテムをかえた姿（null で外す） */
function withItemSeed(c: Character, item: string | null): Character {
  const next = { ...c };
  if (item) next.itemSeed = item;
  else delete next.itemSeed;
  return next;
}

export function useGarage(): Garage {
  const { user, db, uid } = useCloudUser();
  const [local, setLocal] = useState(loadHangar);
  // クラウドの一覧は、画面をまたいで使い回す（src/lib/feed.ts）。次の画面では、待たずにすぐ出る
  const { value: cloud, failed } = useFeed<Character[]>(uid, 'robots', (next, fail) =>
    onSnapshot(
      query(collection(db!, 'users', uid!, 'robots'), orderBy('createdAt', 'desc')),
      (s) => next(s.docs.map((d) => d.data() as Character)),
      fail, // クラウドが読めないときは、このスマホのガレージで遊べるようにする
    ),
  );
  const [left, setLeft] = useState(0);
  // クラウドへ移したあと、このスマホに残っているロボを数え直す
  const showLeft = () => {
    setLocal(loadHangar());
    setLeft(loadHangar().length);
  };

  const moved = useRef<string | null>(null); // このスマホのロボを移すのは、画面を開いて一覧を読めたときに一度
  useEffect(() => {
    if (!uid || !cloud) return;
    fixTexts(cloud, true, () => undefined);
    if (moved.current === uid) return;
    moved.current = uid;
    if (loadHangar().length) moveLocal(uid, new Set(cloud.map((c) => c.seed))).then(showLeft);
  }, [uid, cloud]);

  const isCloud = !!uid && !failed;
  const list = isCloud ? (cloud ?? []) : local;

  const cloudMax = useCloudLimit(uid);
  const limit = isCloud ? cloudMax : GARAGE_LIMIT;

  // 手元では、このスマホの中のロボの文を直す
  useEffect(() => {
    if (import.meta.env.DEV && !isCloud) fixTexts(loadHangar(), false, () => setLocal(loadHangar()));
  }, [isCloud]);
  const ready = user !== undefined && (!isCloud || cloud !== null);

  const add = async (c: Character): Promise<Character> => {
    if (isCloud) {
      try {
        const r = await postRobot(c);
        if (r === 'full') throw new GarageFullError(limit);
        return r;
      } catch (e) {
        if (e instanceof GarageFullError) throw e;
        // つながらないときは、このスマホに取っておき、次にひらいたときにクラウドへ移す
        console.warn('[garage] add', e);
      }
    }
    if (!findBySeed(c.seed) && loadHangar().length >= GARAGE_LIMIT) throw new GarageFullError();
    saveCharacter(c);
    setLocal(loadHangar());
    if (isCloud) setLeft(loadHangar().length);
    return c;
  };

  const remove = async (c: Character) => {
    if (isCloud && db && uid) {
      await deleteDoc(doc(db, 'users', uid, 'robots', c.seed));
      // 空きができたので、このスマホに残っていたロボを移す
      if (loadHangar().length)
        moveLocal(uid, new Set(list.filter((x) => x.seed !== c.seed).map((x) => x.seed))).then(showLeft);
      return;
    }
    deleteCharacter(c.id);
    setLocal(loadHangar());
  };

  const equip = async (c: Character, item: string | null) => {
    if (isCloud) {
      // サーバーの返事を待たずに、先に画面を変える（2027-01-02。変わったことが分からない、という声から）。しまえなかったら、もとにもどす
      const before = c.itemSeed ?? null;
      const show = (from: string | null, to: string | null) =>
        patchFeed<Character[]>(`${uid}/robots`, (l) => l.map((x) => (x.seed === c.seed && (x.itemSeed ?? null) === from ? withItemSeed(x, to) : x)));
      show(before, item);
      try {
        const r = await postApi('/api/robots/equip', { hash: c.seed, item }, { needLogin: true });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
      } catch (e) {
        show(item, before);
        throw e;
      }
      return; // このあと、ほんとうの一覧が onSnapshot で届く
    }
    const cur = findBySeed(c.seed);
    if (!cur) throw new Error('not found');
    updateCharacter(withItemSeed(cur, item));
    setLocal(loadHangar());
  };

  const win = async (c: Character, chapter: number, slot: number): Promise<WinResult> => {
    // 本番では、いつもサーバーに送る（この画面のログインの状態を読み終える前でも。2026-11-23、
    // 勝った直後にまだ読み終えていなくて、このスマホの中に記録しようとして失敗していた）
    if (CLOUD && firestore() && (isCloud || currentUser())) {
      const r = await postApi('/api/robots/win', { hash: c.seed, chapter, slot }, { needLogin: true });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return (await r.json()) as WinResult; // ガレージの一覧は onSnapshot で新しくなる
    }
    // 手元・ログインしていないとき：このスマホの中のロボと進み具合に足す
    const cur = findBySeed(c.seed);
    if (!cur) throw new Error('not found');
    const w = storyWin(cur, loadLocalStory(), chapter, slot);
    if (!w.counted) return w;
    updateCharacter({ ...cur, exp: w.exp, level: w.level });
    addLocalResult(cur.seed, 'story', 'win');
    setLocal(loadHangar());
    saveLocalStory(w.story);
    return w;
  };

  return {
    list,
    ready,
    cloud: isCloud,
    left: isCloud ? left : 0,
    limit,
    full: list.length >= limit,
    find: (seed) => list.find((c) => c.seed === seed),
    add,
    remove,
    equip,
    win,
  };
}
