// 合体（2026-11-29。docs/FUSION.md。次男さんの希望）。画面とサーバーの両方が使う、純粋な計算。
//   ・ベースのロボに、ガレージの別のロボ（相手）を、そのバトルのあいだだけ合体させる。相手はなくならない
//   ・数字（4つそれぞれ）＝ ベース ＋ 相手 × 受けつぐ割合（FUSION_SHARE）× ★の倍率（STAR_POWER）×（その数字の相性 ÷ 4つの相性の平均）。
//     相性 ＝ 属性の相性 × 形の相性 × かくれた相性（2体の写真の印から決まる。順番で変わる）を AFFINITY_MIN〜MAX におさめる。
//     ★は4つの相性の平均で決まる（STAR_STEPS）。全体の増え方は★で、どの数字がよく増えるかは相性で決まる
//   ・スキルと属性はベースのまま。必殺技は「合体必殺技」（相手の型）・特性は相手のもの
//   ・見た目：形・体・うで・足・体つきはベース、頭・せなか・差し色・かざりは相手
//   ・名前：ベースの名前の前半 ＋ 相手の名前の後半
//   ・戦績・経験値・レベルはベースのもの（id・seed・exp・level・record をそのまま残す）
//   ・ストーリーでは、2体とも atLevel でそれぞれのレベルにしてから合体させる（fightLevel はベースのもの）
//   ・⚠️ アイテムを持たせた（withItem）ロボは渡さない。合体するときは、どちらのアイテムも使わない
//   ・数字は npm run sim の「合体」で合わせた（合体しないロボに約60%。アイテムと同じ）

import type { Character, CharacterSpec, Element, Form, Stats } from './types';
import { ELEMENT_INFO, FORM_INFO } from './data';
import { rngFrom } from './random';
import { lookSeed } from './spec';

/** 相手の数字の、どれだけを受けつぐか（相性 1 のとき） */
export const FUSION_SHARE = 0.05;
/** 相性の倍率の、いちばん下と上 */
export const AFFINITY_MIN = 0.4;
export const AFFINITY_MAX = 1.8;
/** かくれた相性の幅 */
const HIDDEN_MIN = 0.7;
const HIDDEN_MAX = 1.4;

type Key = keyof Stats;
const KEYS: Key[] = ['hp', 'sp', 'atk', 'def'];

/** 属性の相性（4つの数字すべてに同じ倍率） */
export const SAME_ELEMENT = 1.25;
export const LIGHT_DARK = 0.7;

function elementAffinity(a: Element, b: Element): { k: number; note?: string } {
  if (a === b) return { k: SAME_ELEMENT, note: `同じ${ELEMENT_INFO[a].label}の属性で、力がまとまった！` };
  if ((a === 'light' && b === 'dark') || (a === 'dark' && b === 'light')) return { k: LIGHT_DARK, note: '光と夜で、力が反発した…' };
  return { k: 1 };
}

/** 形の相性（数字ごとに倍率がちがう）。組み合わせは順番によらない */
const FORM_SAME: Stats = { hp: 1.1, sp: 1.1, atk: 1.1, def: 1.1 };
const FORM_PAIR: Record<string, { k: Stats; up: Key }> = {
  'beast+humanoid': { k: { hp: 1, sp: 1, atk: 1.3, def: 0.9 }, up: 'atk' },
  'floater+humanoid': { k: { hp: 0.9, sp: 1.3, atk: 1, def: 1 }, up: 'sp' },
  'beast+floater': { k: { hp: 1.3, sp: 0.9, atk: 1, def: 1 }, up: 'hp' },
};
const STAT_LABEL: Record<Key, string> = { hp: 'HP', sp: 'SP', atk: 'こうげき', def: 'ぼうぎょ' };

function formAffinity(a: Form, b: Form): { k: Stats; note: string } {
  if (a === b) return { k: FORM_SAME, note: `同じ${FORM_INFO[a].label}どうしで、体がなじんだ` };
  const p = FORM_PAIR[[a, b].sort().join('+')];
  return { k: p.k, note: `${FORM_INFO[a].label}と${FORM_INFO[b].label}で、${STAT_LABEL[p.up]}が上がりやすい` };
}

/** かくれた相性（2体の写真の印と、その順番から決まる。同じ2体・同じ順番なら、いつも同じ） */
function hiddenAffinity(baseSeed: string, partnerSeed: string): Stats {
  const rng = rngFrom(`fusion:${baseSeed}:${partnerSeed}`);
  const r = () => HIDDEN_MIN + rng() * (HIDDEN_MAX - HIDDEN_MIN);
  return { hp: r(), sp: r(), atk: r(), def: r() };
}

export type Stars = 1 | 2 | 3 | 4 | 5;
/** 相性の★の名前 */
export const STAR_LABEL: Record<Stars, string> = { 5: 'ばっちり！', 4: 'いい感じ', 3: 'ふつう', 2: 'いまいち', 1: 'あわない…' };
/** ★を決める、4つの相性の平均のさかい目（★2・★3・★4・★5 になる下の値） */
export const STAR_STEPS = [0.95, 1.07, 1.22, 1.37];

const starsOf = (avg: number): Stars => (1 + STAR_STEPS.filter((s) => avg >= s).length) as Stars;
/**
 * ★ごとの、全体の増え方の倍率。
 * 4つの数字がそろって3%増えると、1レベル上と同じくらい強くなる（約55%）ので、相性の倍率（0.4〜1.8）をそのまま使うと、
 * ★1 と ★5 の勝率が 58% と 64% くらいしか変わらなかった。★で全体の増え方を大きく変え、4つの数字の中の配分だけを相性で決める
 */
export const STAR_POWER: Record<Stars, number> = { 1: 0.35, 2: 0.6, 3: 1, 4: 1.5, 5: 2.2 };

export interface Affinity {
  k: Stats; // 4つの数字の相性（属性 × 形 × かくれた相性）
  avg: number; // k の平均（★を決める）
  stars: Stars;
  mult: Stats; // 4つの数字の、受けつぐ割合にかける倍率（★の倍率 × k ÷ 平均）
  notes: string[]; // 画面に出す理由のひとこと（かくれた相性の中身は出さない）
}

/** 2体の相性（ベースに相手を合体させるとき） */
export function affinityOf(base: Character, partner: Character): Affinity {
  const el = elementAffinity(base.spec.element, partner.spec.element);
  const fm = formAffinity(base.spec.form, partner.spec.form);
  const hd = hiddenAffinity(base.seed, partner.seed);
  const k = {} as Stats;
  for (const key of KEYS) k[key] = Math.min(AFFINITY_MAX, Math.max(AFFINITY_MIN, el.k * fm.k[key] * hd[key]));
  const avg = KEYS.reduce((s, key) => s + k[key], 0) / KEYS.length;
  const stars = starsOf(avg);
  const mult = {} as Stats;
  for (const key of KEYS) mult[key] = (STAR_POWER[stars] * k[key]) / avg;
  return { k, avg, stars, mult, notes: [el.note, fm.note].filter((n): n is string => !!n) };
}

/** 合体した中身（画面に出す） */
export interface FusionInfo {
  partnerSeed: string;
  partnerName: string;
  stars: Stars;
  gain: Stats; // 4つの数字の増えた分
  notes: string[];
  /** 合体する前の2体の見た目（バトルの初めの、合体の演出に使う。段階5） */
  from: { base: CharacterSpec; partner: CharacterSpec };
}

// ── 名前 ──
// 前半・後半の切れ目が「ー」「ッ」「ン」や小さい字で始まらないように、相手の後半は1字ずつ前へずらす
const NO_HEAD = new Set(Array.from('ーッンァィゥェォャュョヮっんぁぃぅぇぉゃゅょ・'));
const chars = (s: string) => Array.from(s);

/** 合体した名前：ベースの名前の前半（半分を切り上げ）＋ 相手の名前の後半（半分を切り上げ） */
export function fusionName(baseName: string, partnerName: string): string {
  const a = chars(baseName);
  const b = chars(partnerName);
  const head = a.slice(0, Math.ceil(a.length / 2)).join('');
  let from = Math.floor(b.length / 2);
  while (from > 0 && NO_HEAD.has(b[from])) from--;
  return head + b.slice(from).join('');
}

/** 合体必殺技の名前：「・」で分けて、ベースの前半 ＋ 相手の後半。「・」が無ければ「ダブル・（相手の必殺技）」 */
export function fusionUltName(baseUlt: string, partnerUlt: string): string {
  const a = baseUlt.split('・');
  const b = partnerUlt.split('・');
  if (a.length < 2 || b.length < 2) return `ダブル・${partnerUlt}`;
  return `${a[0]}・${b[b.length - 1]}`;
}

/** 合体できるか（同じロボどうしは、合体できない） */
export const canFuse = (base: Character, partner: Character) => base.seed !== partner.seed;

/**
 * ベースのロボに相手を合体させた、バトルのあいだだけのロボ。
 * id・seed・戦績・経験値・レベルはベースのもの（戦績と経験値がベースにつくように）。ガレージにはしまわない
 */
export function withFusion(base: Character, partner: Character): Character {
  if (!canFuse(base, partner)) return base;
  const aff = affinityOf(base, partner);
  const gain = {} as Stats;
  for (const key of KEYS) {
    const g = partner.stats[key] * FUSION_SHARE * aff.mult[key];
    gain[key] = key === 'hp' ? Math.round(g / 10) * 10 : Math.round(g);
  }
  const b = base.spec;
  const p = partner.spec;
  const fusion: FusionInfo = { partnerSeed: partner.seed, partnerName: p.name, stars: aff.stars, gain, notes: aff.notes, from: { base: b, partner: p } };
  return {
    ...base,
    item: undefined,
    stats: {
      hp: base.stats.hp + gain.hp,
      sp: base.stats.sp + gain.sp,
      atk: base.stats.atk + gain.atk,
      def: base.stats.def + gain.def,
    },
    spec: {
      ...b,
      name: fusionName(b.name, p.name),
      title: `${b.name}と${p.name}の合体`,
      // 体つき（体の比率の乱数）はベースのまま。lookSeed は名前・差し色・パーツからも作るので、先に決めておく
      look: lookSeed(b),
      parts: { ...b.parts, head: p.parts.head, back: p.parts.back },
      colors: { ...b.colors, secondary: p.colors.secondary, accent: p.colors.accent },
      ultimate: { ...p.ultimate, name: fusionUltName(b.ultimate.name, p.ultimate.name) },
      trait: p.trait,
    },
    fusion,
  };
}
