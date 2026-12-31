// 窓口（routes/）の、決まった形。index.ts がログインを確かめてから呼び、返ってきた答えを送る。

import type { Response } from 'firebase-functions/v2/https';
import type { AiOptions } from '../../server/common';

/** 窓口に渡すもの */
export interface Ctx {
  uid: string;
  family: boolean; // 家族（ALLOWED_EMAILS）か
  limit: number; // ガレージ（とアイテムの置き場）に入る数
  body: any; // 届いた中身（まだ確かめていない）
  ai: AiOptions;
  hiddenRule: string;
}

export interface Reply {
  status: number;
  data: unknown;
}
export type Route = (c: Ctx) => Promise<Reply>;

export const ok = (data: unknown): Reply => ({ status: 200, data });
/** ことわる。error は、画面が見分けるための印（画面に出す文ではない） */
export const no = (status: number, error: string, more: object = {}): Reply => ({ status, data: { error, ...more } });

export const send = (res: Response, r: Reply) => void res.status(r.status).json(r.data);
