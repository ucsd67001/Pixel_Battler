// 画面の行き来と、ブラウザ（スマホ）の「もどる」（2026-12-31）。
//   ・画面を開くたびに、ブラウザの履歴に一つ積む。「もどる」をおすと、ゲームから出ずに前の画面へもどる
//   ・もう通った画面へ行くときは、そこまで履歴をまきもどす（行ったり来たりしても、たまらない）
//   ・タイトルでは、「もどる」でゲームから出る（ふつうのページと同じ）
//   ・スマホのメニュー（☰）も一つに数える。開いているときの「もどる」は、メニューをとじるだけ
//   ・バトルは setBackGuard で「もどる」を受けとり、やめるかどうかを聞く
// 履歴に「もどる」の中で積み直すと、Chrome はそれを飛ばすことがある。積むのは、できるだけ画面をおしたときにする

import { useEffect, useRef, useState } from 'react';

interface Entry<S> {
  screen: S;
  menu?: boolean;
}

/** 「もどる」を受けとる。true を返すと、画面はそのまま（あとで resumeHistory か、画面の移動をする） */
let guard: (() => boolean) | null = null;
export const setBackGuard = (g: (() => boolean) | null) => {
  guard = g;
};

let resume: () => void = () => {};
/** guard で「もどる」を止めたあと、いまの画面を続けるとき、履歴を元の数に合わせる */
export const resumeHistory = () => resume();

export function useScreens<S extends { name: string }>(
  first: () => S,
  /** その画面の URL の # から後ろ（無ければ ''） */
  hashOf: (s: S) => string,
  /** 「もどる」で画面をはなれるとき（部屋から出る、など） */
  onLeave: (from: S, to: S) => void,
) {
  const [top, setTop] = useState<Entry<S>>(() => ({ screen: first() }));
  const leaveRef = useRef(onLeave);
  leaveRef.current = onLeave;

  const [nav] = useState(() => {
    let stack: Entry<S>[] = [top]; // 通ってきた画面。最後がいまの画面
    let pos = 0; // ブラウザの履歴が、いま何番目にいるか
    let moving = false; // history.go は少しあとに終わる。それまでは何もしない

    // ブラウザの履歴を、stack に合わせる
    const sync = () => {
      if (moving) return;
      const want = stack.length - 1;
      if (pos > want) {
        moving = true;
        history.go(want - pos);
        return;
      }
      const url = (i: number) => location.pathname + location.search + hashOf(stack[i].screen);
      history.replaceState({ pb: pos }, '', url(pos));
      while (pos < want) {
        pos++;
        history.pushState({ pb: pos }, '', url(pos));
      }
    };
    const set = (next: Entry<S>[]) => {
      stack = next;
      setTop(next[next.length - 1]);
      sync();
    };
    const plain = () => stack.filter((e) => !e.menu);

    const onPop = (e: PopStateEvent) => {
      const i = (e.state as { pb?: number } | null)?.pb;
      if (moving) {
        moving = false;
        pos = i ?? 0;
        return sync();
      }
      pos = i ?? pos + 1; // しるしが無いのは、URL の # を手で書きかえたとき（一つ先に進んでいる）
      if (pos >= stack.length - 1) return sync(); // 「すすむ」は使わない（終わったバトルに入らないように）
      const now = stack[stack.length - 1];
      if (!now.menu && guard?.()) return;
      const next = stack.slice(0, pos + 1);
      const to = next[pos];
      if (to.screen !== now.screen) leaveRef.current(now.screen, to.screen);
      set(next);
    };

    return {
      start() {
        // 読みこみ直したときは、前の履歴が残っている。はじめの画面のところまで、まきもどす
        pos = (history.state as { pb?: number } | null)?.pb ?? 0;
        window.addEventListener('popstate', onPop);
        resume = sync;
        sync();
        return () => window.removeEventListener('popstate', onPop);
      },
      go(screen: S) {
        const s = plain();
        // タイトルは、いつもいちばん下
        const at = screen.name === 'title' ? 0 : s.findIndex((e) => e.screen.name === screen.name);
        set([...(at < 0 ? s : s.slice(0, at)), { screen }]);
      },
      setMenu(open: boolean) {
        const s = plain();
        set(open ? [...s, { screen: s[s.length - 1].screen, menu: true }] : s);
      },
    };
  });
  useEffect(() => nav.start(), [nav]);

  return { screen: top.screen, menu: !!top.menu, go: nav.go, setMenu: nav.setMenu };
}
