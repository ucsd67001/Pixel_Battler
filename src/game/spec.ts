// AIが返す設計図の形（JSON Schema）と、受け取ったものを安全な形にそろえる処理。
// サーバーとブラウザの両方から使う。

import {
  ARMS, BACKS, BODIES, ELEMENTS, FORMS, HEADS, LEGS, SKILL_KINDS, TRAITS, ULT_STYLES, WEAPONS,
  type CharacterSpec, type Element,
} from './types';
import { colorOf, en, obj, pickOf, str, textOf } from './clean';
import { ELEMENT_INFO } from './data';
import { seedFrom } from './random';

const level = { type: 'integer', enum: [1, 2, 3, 4, 5] };

export const SPEC_JSON_SCHEMA = obj({
  motif: str,
  name: str,
  title: str,
  description: str,
  form: en(FORMS),
  element: en(ELEMENTS),
  bias: obj({ hp: level, sp: level, atk: level, def: level }),
  parts: obj({
    head: en(HEADS),
    body: en(BODIES),
    arms: en(ARMS),
    legs: en(LEGS),
    back: en(BACKS),
    weapon: en(WEAPONS),
  }),
  colors: obj({ primary: str, secondary: str, accent: str, eye: str }),
  skill: obj({ name: str, kind: en(SKILL_KINDS), description: str }),
  ultimate: obj({ name: str, style: en(ULT_STYLES), description: str, shout: str }),
  trait: en(TRAITS),
  bonus: { type: 'integer', enum: [0, 1] },
});

function lv(v: unknown): number {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(5, Math.max(1, n)) : 3;
}

/** 写真の印（SHA-256 の16進64けた）の形か */
export const isHash = (s: unknown): s is string => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s);

/** 受け取った設計図を、決まった形・長さ・選択肢にそろえる */
export function sanitizeSpec(raw: any): CharacterSpec {
  const r = raw ?? {};
  const element: Element = pickOf(r.element, ELEMENTS, 'light');
  const base = ELEMENT_INFO[element].color;
  return {
    motif: textOf(r.motif, 24, 'ふしぎな写真'),
    name: textOf(r.name, 12, 'ノーネーム'),
    title: textOf(r.title, 14, '名もなき戦士'),
    description: textOf(r.description, 70, ''),
    form: pickOf(r.form, FORMS, 'humanoid'),
    element,
    bias: {
      hp: lv(r.bias?.hp),
      sp: lv(r.bias?.sp),
      atk: lv(r.bias?.atk),
      def: lv(r.bias?.def),
    },
    parts: {
      head: pickOf(r.parts?.head, HEADS, 'vfin'),
      body: pickOf(r.parts?.body, BODIES, 'standard'),
      arms: pickOf(r.parts?.arms, ARMS, 'standard'),
      legs: pickOf(r.parts?.legs, LEGS, 'standard'),
      back: pickOf(r.parts?.back, BACKS, 'none'),
      weapon: pickOf(r.parts?.weapon, WEAPONS, 'sword'),
    },
    colors: {
      primary: colorOf(r.colors?.primary, '#e8ecf4'),
      secondary: colorOf(r.colors?.secondary, base),
      accent: colorOf(r.colors?.accent, '#ffcc33'),
      eye: colorOf(r.colors?.eye, '#38f2ff'),
    },
    skill: {
      name: textOf(r.skill?.name, 16, 'スキル'),
      kind: pickOf(r.skill?.kind, SKILL_KINDS, 'strike'),
      description: textOf(r.skill?.description, 48, ''),
    },
    ultimate: {
      name: textOf(r.ultimate?.name, 16, '必殺技'),
      style: pickOf(r.ultimate?.style, ULT_STYLES, 'beam'),
      description: textOf(r.ultimate?.description, 48, ''),
      shout: textOf(r.ultimate?.shout, 24, 'いくぞ！'),
    },
    trait: pickOf(r.trait, TRAITS, 'fighter'),
    bonus: r.bonus === 1 ? 1 : 0,
    ...(Number.isInteger(r.look) && r.look >= 0 && r.look < 2 ** 32 ? { look: r.look as number } : {}),
    ...(r.bare === 1 ? { bare: 1 as const } : {}),
  };
}

/** 見た目（体の比率）の乱数の種。同じ設計図なら、どのスマホでも同じ体つきになる */
export function lookSeed(spec: CharacterSpec): number {
  if (spec.look !== undefined) return spec.look;
  return seedFrom(`body|${spec.name}|${spec.motif}|${spec.colors.primary}|${spec.colors.secondary}|${Object.values(spec.parts).join(',')}`);
}
