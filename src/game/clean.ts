// AI の答えや、ほかの画面から届いたものを、決まった形・長さ・選択肢にそろえる部品（ロボの spec.ts と、アイテムの items.ts が使う）。
// AI に返してほしい形（JSON Schema）を書くための部品も、ここに置く。

// ── JSON Schema の部品 ──
export const str = { type: 'string' } as const;
export const en = (values: readonly string[]) => ({ type: 'string', enum: [...values] });
export const obj = (props: Record<string, unknown>) => ({
  type: 'object',
  properties: props,
  required: Object.keys(props),
  additionalProperties: false,
});

// ── 受け取ったものをそろえる ──
/** 決まった選択肢のどれか。ちがえば fallback */
export function pickOf<T extends string>(v: unknown, list: readonly T[], fallback: T): T {
  return typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : fallback;
}

/** max 文字までの文。空なら fallback */
export function textOf(v: unknown, max: number, fallback: string): string {
  if (typeof v !== 'string') return fallback;
  const t = v.replace(/[\u0000-\u001f]/g, '').trim();
  return t ? [...t].slice(0, max).join('') : fallback;
}

/** #rrggbb の色（小文字）。ちがえば fallback */
export function colorOf(v: unknown, fallback: string): string {
  return typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v.trim()) ? v.trim().toLowerCase() : fallback;
}
