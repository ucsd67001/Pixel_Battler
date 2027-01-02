// プレイヤーの記録：ストーリーの進み具合・戦績・ニックネーム（ガレージ＝garage.ts から 2026-12-31 に分けた）。
//   ・ログインしているとき：クラウド（Firestore の users/{uid} の story・stats・nickname）。見るのは本人だけ、書くのはサーバーだけ
//   ・手元（npm run dev）・ログインしていないとき：このスマホの中（localStorage）

import { useEffect, useMemo, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import type { Character } from './types';
import { findBySeed, updateCharacter } from './storage';
import { EMPTY_STORY, readStory, type StoryProgress } from './progress';
import { checkNickname, readNickname } from './profile';
import { addResult, EMPTY_RECORD, MIN_BATTLE_MS, readRecord, type BattleRecord, type BattleResult, type RecordMode } from './record';
import { CLOUD, currentUser, firestore, useCloudUser } from '../lib/firebase';
import { postApi } from '../lib/api';
import { useFeed } from '../lib/feed';
import { readLocal, writeLocal } from '../lib/local';

// ── ストーリーの進み具合 ──
//   ・クラウド：Firestore の users/{uid} の story（見るのは本人だけ。書くのはサーバーだけ。/api/robots/win が進める）
//   ・手元・ログインしていないとき：このスマホの中（localStorage）
const STORY_KEY = 'pb.story.v1';
const storyWatchers = new Set<() => void>();
export const loadLocalStory = () => readLocal(STORY_KEY, readStory);
export function saveLocalStory(p: StoryProgress) {
  writeLocal(STORY_KEY, p);
  storyWatchers.forEach((f) => f());
}

/**
 * users/{uid} の欄を一つ読むフック（ストーリーの進み具合・戦績・ニックネームが使う）。
 *   ・クラウド：onSnapshot（同じ文書を見るフックが何本あっても一本。画面をまたいで使い回す＝src/lib/feed.ts）
 *   ・手元・ログインしていないとき：loadLocal で読む（watchers に知らせが来たら読み直す）
 * 読みこみ中は null。読めなかったときは failed
 */
function useUserField<T>(
  read: (data: Record<string, unknown> | undefined) => T,
  loadLocal: () => T,
  watchers: Set<() => void>,
  failed: T,
): { value: T | null; uid: string | null } {
  const { user, db, uid } = useCloudUser();
  const [local, setLocal] = useState(loadLocal);
  useEffect(() => {
    const f = () => setLocal(loadLocal());
    watchers.add(f);
    return () => void watchers.delete(f);
  }, []); // loadLocal と watchers は、どれもこのファイルの中の決まったもの（変わらない）
  const feed = useFeed<Record<string, unknown>>(uid, 'me', (next, fail) =>
    onSnapshot(doc(db!, 'users', uid!), (s) => next(s.data() ?? {}), fail),
  );
  // read は、どれもこのファイルの中の決まったもの
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const cloud = useMemo(() => (feed.failed ? failed : feed.value && read(feed.value)), [feed.failed, feed.value]);
  const value = uid ? cloud : user === undefined && CLOUD ? null : local;
  return { value, uid };
}

/** ストーリーの進み具合（読みこみ中は null） */
export function useStory(): StoryProgress | null {
  return useUserField((d) => readStory(d?.story), loadLocalStory, storyWatchers, EMPTY_STORY).value;
}

// ── 戦績（2026-11-25。src/game/record.ts） ──
//   ・クラウド：Firestore の users/{uid} の stats と、ガレージのロボの record（書くのはサーバーだけ）
//   ・手元・ログインしていないとき：このスマホの中（localStorage と、このスマホのガレージのロボ）
const STATS_KEY = 'pb.stats.v1';
const statsWatchers = new Set<() => void>();
const loadLocalStats = () => readLocal(STATS_KEY, readRecord);
/** 結果を一つ、このスマホの中の戦績（プレイヤーとロボ）に足す */
export function addLocalResult(seed: string, mode: RecordMode | 'story', result: BattleResult) {
  writeLocal(STATS_KEY, addResult(loadLocalStats(), mode, result));
  const cur = findBySeed(seed);
  if (cur) updateCharacter({ ...cur, record: addResult(readRecord(cur.record), mode, result) });
  statsWatchers.forEach((f) => f());
}

/** プレイヤーの戦績（読みこみ中は null） */
export function useStats(): BattleRecord | null {
  return useUserField((d) => readRecord(d?.stats), loadLocalStats, statsWatchers, EMPTY_RECORD).value;
}

// ── ニックネーム（2026-11-25。src/game/profile.ts） ──
//   ・クラウド：Firestore の users/{uid} の nickname（書くのはサーバーだけ。/api/profile）
//   ・手元・ログインしていないとき：このスマホの中
const NICK_KEY = 'pb.nick.v1';
const nickWatchers = new Set<() => void>();
const loadLocalNick = () => {
  try {
    return readNickname(localStorage.getItem(NICK_KEY));
  } catch {
    return '';
  }
};

/** ニックネームの答え（もらえなかったときは、理由つきで失敗にする） */
export class NicknameError extends Error {}

/** 自分のニックネーム（読みこみ中は null。決めていなければ ''）と、決める・変える（空で消す） */
export function useNickname(): { nickname: string | null; save(n: string): Promise<string> } {
  const { value: nickname, uid } = useUserField((d) => readNickname(d?.nickname), loadLocalNick, nickWatchers, '');
  const save = async (n: string): Promise<string> => {
    const r = checkNickname(n);
    if (!r.ok) throw new NicknameError(r.reason);
    if (uid) {
      const res = await postApi('/api/profile', { nickname: r.nickname }, { needLogin: true });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new NicknameError(body?.reason ?? `保存できませんでした（HTTP ${res.status}）`);
      return String(body.nickname ?? ''); // 一覧は onSnapshot で新しくなる
    }
    try {
      if (r.nickname) localStorage.setItem(NICK_KEY, r.nickname);
      else localStorage.removeItem(NICK_KEY);
    } catch {
      // 入れられなくても、遊ぶのは続けられる
    }
    nickWatchers.forEach((f) => f());
    return r.nickname;
  };
  return { nickname, save };
}

/** バトルの整理券（クラウドではサーバーが出す番号。手元では、始めた時刻だけ） */
export interface BattleTicket {
  id: string | null; // クラウドの整理券（手元では null）
  mode: RecordMode;
  seed: string;
  at: number;
}

const cloudNow = () => CLOUD && !!firestore() && !!currentUser();

/**
 * バトルを始めるときに呼ぶ。自分のガレージのロボで戦うときだけ、整理券をもらう。
 * battle＝ふたりで対戦のバトルの番号。もらえなかったとき（つながらないなど）は null（そのバトルは数えない）。
 * 合体したロボのときは、合体の相手の写真の印も送る（サーバーが、相手もその人のガレージにいるかを確かめる。2026-11-29）
 */
export async function startRecord(mode: RecordMode, c: Character, battle?: string): Promise<BattleTicket | null> {
  if (c.source !== 'ai' && c.source !== 'local') return null;
  const at = Date.now();
  if (!cloudNow()) return { id: null, mode, seed: c.seed, at };
  try {
    const r = await postApi('/api/battle/start', { mode, hash: c.seed, battle, partner: c.fusion?.partnerSeed }, { needLogin: true });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const id = (await r.json()).ticket;
    return typeof id === 'string' ? { id, mode, seed: c.seed, at } : null;
  } catch (e) {
    console.warn('[record] start', e);
    return null;
  }
}

/** バトルが終わったら呼ぶ。数えてもらえたら true */
export async function endRecord(t: BattleTicket, result: BattleResult): Promise<boolean> {
  try {
    if (t.id) {
      const r = await postApi('/api/battle/end', { ticket: t.id, result }, { needLogin: true });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return !!(await r.json()).counted;
    }
    // 手元：サーバーと同じく、短すぎるバトルは数えない
    if (Date.now() - t.at < MIN_BATTLE_MS) return false;
    addLocalResult(t.seed, t.mode, result);
    return true;
  } catch (e) {
    console.warn('[record] end', e);
    return false;
  }
}
