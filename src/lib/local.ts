// このスマホ（ブラウザ）の中に覚えておくものの、読み書き（localStorage）。
// 使えないとき（容量がいっぱい・設定で止めてある）でも遊べるように、失敗しても止まらない。

/** 読む。無い・こわれているときは null を read に渡す */
export function readLocal<T>(key: string, read: (raw: any) => T): T {
  let raw: unknown = null;
  try {
    raw = JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    // こわれていたら、無いのと同じにする
  }
  return read(raw);
}

/** 書く。入れられたら true（入れられなくても、遊ぶのは続けられる） */
export function writeLocal(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/** ロボやアイテムの一覧を読む */
export const readLocalList = <T,>(key: string): T[] => readLocal(key, (x) => (Array.isArray(x) ? (x as T[]) : []));

/** ロボやアイテムの一覧を書く。容量があふれたら、写真の縮小画像（thumb）を外して入れ直す */
export function writeLocalList<T extends { thumb?: string }>(key: string, list: T[]) {
  if (!writeLocal(key, list)) writeLocal(key, list.map((x) => ({ ...x, thumb: undefined })));
}
