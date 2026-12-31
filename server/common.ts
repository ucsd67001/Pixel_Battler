// ロボ（analyze.ts・garage.ts）と、アイテム（items.ts）の両方が使う部品。

/** 設計図の取り置き。置く場所は呼ぶ側が渡す：手元はファイル（vite.config.ts）、Firebase は Firestore（functions/src/store.ts） */
export interface Cache<T> {
  get(key: string): Promise<unknown | null>;
  set(key: string, spec: T): Promise<void>;
}

/** AI を呼ぶのに要るもの。⚠️ 鍵はログやエラーに出さない */
export interface AiOptions {
  apiKey: string;
  model: string;
}

/** エラーの文を、ログや答えに出せる長さにする */
export const errText = (e: unknown, max = 200) => String((e as Error)?.message ?? e).slice(0, max);

const IMAGE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
export const isImage = (s: string) => IMAGE.test(s);

const THUMB = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;
const THUMB_MAX = 120_000; // 縮小画像（160ピクセル）はふつう 10KB ほど
/** 画面から届いた縮小画像。形がおかしければ、無いことにする */
export const readThumb = (v: unknown): string | undefined =>
  typeof v === 'string' && v.length <= THUMB_MAX && THUMB.test(v) ? v : undefined;

// ── OpenAI ──
const REASONING = /^(gpt-5|gpt-6|o1|o3|o4)/;

/** 予備のモデル。決めたモデルで失敗したら、こちらでもう一度ためす */
const BACKUP_MODEL = 'gpt-4.1-mini';
/** ためす順のモデル（決めたモデル → 予備） */
export const modelsFor = (model: string) => (model === BACKUP_MODEL ? [model] : [model, BACKUP_MODEL]);

/** OpenAI に聞いて、決まった形（JSON Schema）の答えをもらう */
export async function chat(model: string, apiKey: string, name: string, schema: unknown, messages: unknown[]): Promise<unknown> {
  const body: Record<string, unknown> = {
    model,
    messages,
    response_format: {
      type: 'json_schema',
      json_schema: { name, strict: true, schema },
    },
  };
  // 新しい世代のモデルは指定の名前が違う（GEMu の llm_params.py と同じ読み替え）
  if (REASONING.test(model)) {
    body.max_completion_tokens = 2000;
    body.reasoning_effort = 'none';
  } else {
    body.max_tokens = 1500;
    body.temperature = 0.9;
  }
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 300);
    throw new Error(`OpenAI HTTP ${res.status}: ${detail}`);
  }
  const data: any = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  if (!content) throw new Error('OpenAI returned empty content');
  return JSON.parse(content);
}

/** モデルを順にためして、はじめにうまくいった答え（どれもだめなら null）。label＝ログに出す名前 */
export async function chatAny(label: string, ai: AiOptions, name: string, schema: unknown, messages: unknown[]): Promise<any> {
  for (const model of modelsFor(ai.model)) {
    try {
      return await chat(model, ai.apiKey, name, schema, messages);
    } catch (e) {
      console.warn(`[${label}] ${model} failed: ${errText(e)}`);
    }
  }
  return null;
}

/** 写真を見せるときの、AI への頼み方。avoid＝前の答えに入っていた、小学校で習わない漢字（名指しして、使わないように頼む） */
export function photoMessages(system: string, prompt: string, image: string, avoid: string[] = []): unknown[] {
  const text = avoid.length
    ? `${prompt}\n注意：「${avoid.join('」「')}」は小学校で習わない漢字なので、使わないでください（ひらがなかカタカナにするか、やさしい言葉に言いかえる）。`
    : prompt;
  return [
    { role: 'system', content: system },
    {
      role: 'user',
      content: [
        { type: 'text', text },
        { type: 'image_url', image_url: { url: image, detail: 'low' } },
      ],
    },
  ];
}

/** 文だけを書き直してもらうときの、答えの形（どの欄も文） */
export const textSchema = (fields: readonly string[]) => ({
  type: 'object',
  additionalProperties: false,
  required: [...fields],
  properties: Object.fromEntries(fields.map((k) => [k, { type: 'string' }])),
});
