// クラウド（Firestore）の見張りを、画面をまたいで使い回す（2027-01-02）。
// 前は、画面を開くたびに見張りを始め直していたので、そのたびに「読みこんでいます」が出て、数も「0体」から始まっていた。
//   ・同じ名前（key）の見張りは、いつも一本だけ。画面を閉じても止めず、次の画面は、もう読んであるものをすぐ出す
//   ・key は「uid/何か」。人が変わったら（ログアウトも）、前の人の見張りは止めて、読んだものも忘れる

import { useEffect, useReducer } from 'react';

interface Feed {
  value: unknown; // まだ読んでいなければ null
  failed: boolean;
  subs: Set<() => void>;
  stop: () => void;
}
const feeds = new Map<string, Feed>();

/** start：見張りを始めて、止める関数を返す（onSnapshot の形） */
export type FeedStart<T> = (next: (v: T) => void, fail: (e: unknown) => void) => () => void;

function open<T>(key: string, start: FeedStart<T>): Feed {
  const old = feeds.get(key);
  if (old && !old.failed) return old;
  const f: Feed = { value: null, failed: false, subs: old?.subs ?? new Set(), stop: () => undefined };
  feeds.set(key, f);
  const tell = () => f.subs.forEach((s) => s());
  f.stop = start(
    (v) => {
      f.value = v;
      tell();
    },
    (e) => {
      console.warn(`[feed] ${key.split('/')[1]}`, e);
      f.failed = true; // 次に画面を開いたときに、また試す
      tell();
    },
  );
  return f;
}

/** その人の見張りだけを残す */
function keepOnly(uid: string | null) {
  for (const [key, f] of feeds) {
    if (uid && key.startsWith(`${uid}/`)) continue;
    f.stop();
    feeds.delete(key);
  }
}

/** 読んであるものを、先に書きかえて見せる（ほんとうの中身が届いたら、そちらになる） */
export function patchFeed<T>(key: string, change: (v: T) => T) {
  const f = feeds.get(key);
  if (!f || f.value === null) return;
  f.value = change(f.value as T);
  f.subs.forEach((s) => s());
}

/** クラウドの見張りを読む。uid が null（手元・ログインしていない）なら、何もしない。value は、読みこみ中なら null */
export function useFeed<T>(uid: string | null, name: string, start: FeedStart<T>): { value: T | null; failed: boolean } {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const key = `${uid}/${name}`;
  useEffect(() => {
    keepOnly(uid);
    if (!uid) return;
    const f = open(key, start);
    f.subs.add(redraw);
    redraw(); // 始めたとたんに届いていることもある
    return () => void f.subs.delete(redraw);
    // start は、key が同じなら同じもの
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, key]);
  const f = uid ? feeds.get(key) : undefined;
  return { value: (f?.value ?? null) as T | null, failed: !!f?.failed };
}
