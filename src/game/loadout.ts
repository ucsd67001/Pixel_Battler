// 戦う前の選び方（2026-11-29。docs/FUSION.md の段階2）：そのまま・アイテム・合体（どれか1つ）。
//   ・アイテム：ガレージのロボに持たせているアイテム（itemSeed）で戦う
//   ・合体：ガレージの別のロボ（partner）を、そのバトルのあいだだけ合体させる（src/game/fusion.ts）
//   ・ストーリーでは、2体とも、それぞれのレベルの数字にしてから（atLevel）、アイテムを持たせる・合体させる
//   ・ロボごとに、前に選んだ選び方と合体の相手を、このスマホに覚えておく（localStorage の pb.loadout.v1。消えても遊べる）

import type { Character } from './types';
import { atLevel, levelOf } from './level';
import { canFuse, withFusion } from './fusion';

export type LoadoutMode = 'none' | 'item' | 'fusion';
export interface Loadout {
  mode: LoadoutMode;
  partner?: string; // 合体の相手の写真の印
}

const KEY = 'pb.loadout.v1';

function readAll(): Record<string, Loadout> {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

/** そのロボで前に選んだ選び方（無ければ、アイテムを持っていれば「アイテム」、なければ「そのまま」） */
export function readLoadout(c: Character): Loadout {
  const l = readAll()[c.seed];
  if (l && (l.mode === 'none' || l.mode === 'item' || l.mode === 'fusion')) {
    return { mode: l.mode, partner: typeof l.partner === 'string' ? l.partner : undefined };
  }
  return { mode: c.itemSeed ? 'item' : 'none' };
}

export function saveLoadout(c: Character, l: Loadout) {
  try {
    const all = readAll();
    all[c.seed] = l;
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* 覚えられなくても遊べる */
  }
}

/** 合体の相手（ガレージにいて、ベースとちがうロボ）。いなければ undefined */
export function partnerOf(base: Character, l: Loadout, list: Character[]): Character | undefined {
  if (l.mode !== 'fusion' || !l.partner) return undefined;
  const p = list.find((x) => x.seed === l.partner);
  return p && canFuse(base, p) ? p : undefined;
}

/**
 * 戦う姿にする。arm はアイテムを持たせる関数（itemBox の arm）。story のときは、2体ともそれぞれのレベルの数字にする。
 * 合体の相手が見つからないときは、そのまま戦う
 */
export function buildFighter(
  base: Character,
  l: Loadout,
  list: Character[],
  arm: (c: Character) => Character,
  story = false,
): Character {
  const lv = (c: Character) => (story ? atLevel(c, levelOf(c)) : c);
  if (l.mode === 'item') return arm(lv(base));
  if (l.mode === 'fusion') {
    const p = partnerOf(base, l, list);
    if (p) return withFusion(lv(base), lv(p));
  }
  return lv(base);
}
