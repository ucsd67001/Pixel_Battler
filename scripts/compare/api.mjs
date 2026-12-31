// 窓口（functions/src/index.ts をまとめたもの）に、決まった頼みを順に送り、答えとデータを書き出す。
// 時計・さいころ・AI の答えは決まったものなので、同じコードなら、いつも同じ結果になる。使い方は ../compare.mjs
//   node api.mjs <まとめた窓口> <書き出す先>
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';

const [, , bundle, out] = process.argv;
const log = [];
let now = Date.UTC(2026, 11, 31, 3);
Date.now = () => now;
let s = 7;
Math.random = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
for (const k of ['log', 'warn']) console[k] = () => {};
const H = (x) => createHash('sha256').update(x).digest('hex');
// AI の代わり。写真（の文字）に HARD があると習わない漢字と武器の言葉を返し、FAILONE は1つ目のモデルだけ、FAILALL は全部失敗する
const robotSpec = (n, extra = {}) => ({ motif: 'りんご', name: n, title: '赤い勇者', description: '元気なロボ', form: 'humanoid', element: 'blaze', bias: { hp: 3, sp: 3, atk: 3, def: 3 }, parts: { head: 'mono', body: 'heavy', arms: 'heavy', legs: 'heavy', back: 'cannons', weapon: 'hammer' }, colors: { primary: '#AA3322', secondary: '#112233', accent: '#ffcc00', eye: '#00ffcc' }, skill: { name: 'パンチ', kind: 'strike', description: '強く打つ' }, ultimate: { name: 'ギガ', style: 'meteor', description: '落とす', shout: 'いくぞ' }, trait: 'first', bonus: 1, ...extra });
let ai = 0;
const calls = [];
globalThis.fetch = async (_u, o) => {
  const b = JSON.parse(o.body);
  calls.push(H(o.body).slice(0, 12));
  ai++;
  const name = b.response_format.json_schema.name;
  const txt = JSON.stringify(b.messages);
  if (txt.includes('FAILALL') || (txt.includes('FAILONE') && b.model !== 'gpt-4.1-mini')) return { ok: false, status: 500, text: async () => 'down' };
  let c;
  if (name === 'character_spec') c = robotSpec('ロボ' + (ai % 9), txt.includes('HARD') ? { description: '薔薇の剣で斬る', title: '煌く者' } : {});
  else if (name === 'item_spec') c = { motif: 'かさ', name: txt.includes('HARD') ? '煌剣' : 'かさソード', kind: 'sword', element: 'tide', description: 'ぬれない', colors: { primary: '#123456', secondary: '#654321', accent: '#abcdef' }, deco: 'none', bonus: 1 };
  else if (name === 'item_text') c = { name: 'きらきら', description: 'ぬれない', motif: 'かさ' };
  else c = Object.fromEntries(Object.keys(b.response_format.json_schema.schema.properties).map((k) => [k, 'やさしい文' + k.length]));
  return { ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(c) } }] }) };
};
const { api } = createRequire(import.meta.url)(bundle);
const store = globalThis.__store;
store.set('meta/migrations', { exp2: 'TS' });
const call = async (path, body, who = 'user00000001|a@x.jp', method = 'POST') => {
  const r = { status: 200 };
  const res = {
    status: (n) => ((r.status = n), res),
    json: (d) => ((r.data = JSON.parse(JSON.stringify(d))), res),
  };
  await api({ path, method, body, get: (h) => (h.toLowerCase() === 'authorization' && who ? 'Bearer ' + who : undefined) }, res);
  log.push([path, typeof body === 'string' ? body.slice(0, 40) : JSON.stringify(body ?? null).slice(0, 90), who, r]);
  return r;
};
const paths = ['analyze', 'items', 'robots', 'robots/fix', 'robots/equip', 'robots/win', 'garage', 'rival', 'battle/start', 'battle/end', 'profile', 'ranking'].map((x) => '/api/' + x);
const img = (t) => 'data:image/jpeg;base64,' + t;
const wait = (ms) => (now += ms);
for (const p of [...paths, '/api/health', '/api/none', '/api/robotsx', '/']) {
  await call(p, {}, 'user00000001|a@x.jp', 'GET');
  await call(p, {}, null);
  await call(p, {}, 'zz');
  await call(p, {}, 'user00000001|a@x.jp|no');
  await call(p, '{bad');
  await call(p, '{}');
  await call(p, undefined);
  await call(p, { hash: 'x', mode: 'cpu', result: 'win' });
  await call(p, [1]);
  await call(p, 'null');
}
await call('/api/garage', {}, 'f|FAM@x.jp');
await call('/api/garage', {}, 'g|two@x.jp');
// 写真 → ロボ → ガレージ
for (const t of ['AAAA', 'HARD', 'FAILONE', 'FAILALL', 'HARDFAILONE']) {
  const hash = H(t);
  await call('/api/analyze', { image: img(t), hash });
  await call('/api/analyze', { image: img(t), hash });
  await call('/api/robots', { hash, spec: robotSpec('おくった'), source: t === 'FAILALL' ? 'local' : 'ai', thumb: img('TTTT'), createdAt: now - 5000, exp: 999 });
  await call('/api/robots', { hash, spec: {}, source: 'ai' });
  await call('/api/items', { hash, image: img(t), thumb: img('TT'), colors: ['#112233', '#445566'] });
  await call('/api/items', { hash, image: img(t), colors: ['#112233'] });
}
await call('/api/analyze', { image: 'nope', hash: H('q') });
await call('/api/analyze', { image: img('A'), hash: 'q' });
await call('/api/items', { hash: H('zz'), image: 'nope', colors: [] });
// 上限（一日・家族以外の全員・置き場）
for (let i = 0; i < 12; i++) await call('/api/analyze', { image: img('B' + i), hash: H('B' + i) }, 'lim|l@x.jp');
for (let i = 0; i < 32; i++) await call('/api/robots', { hash: H('R' + i), spec: robotSpec('ロボ' + (i % 9)), source: i % 2 ? 'ai' : 'local' }, 'many|m@x.jp');
await call('/api/analyze', { image: img('C'), hash: H('C') }, 'many|m@x.jp');
for (let i = 0; i < 31; i++) {
  if (i % 9 === 0) wait(86400e3);
  await call('/api/items', { hash: H('I' + i), image: img('I' + i), colors: ['#aabbcc'] }, 'many|m@x.jp');
}
store.set('usage/_guests_' + new Date(now + 9 * 3600e3).toISOString().slice(0, 10), { count: 200 });
await call('/api/analyze', { image: img('D'), hash: H('D') }, 'n|n@x.jp');
await call('/api/items', { image: img('D'), hash: H('D'), colors: [] }, 'n|n@x.jp');
await call('/api/analyze', { image: img('D'), hash: H('D') }, 'f|fam@x.jp');
// アイテムを持たせる・文を直す・ストーリー
const a = H('AAAA'), h = H('HARD');
for (const b of [{ hash: a, item: a }, { hash: a, item: H('no') }, { hash: H('no'), item: a }, { hash: a, item: null }, { hash: a, item: h }]) await call('/api/robots/equip', b);
const old = 'users/user00000001/robots/' + a;
store.set(old, { ...store.get(old), spec: { ...store.get(old).spec, bare: 0, description: '剣で薔薇を斬る', title: '煌く剣' }, level: undefined });
await call('/api/robots/fix', { hash: a });
await call('/api/robots/fix', { hash: a });
await call('/api/robots/fix', { hash: H('no') });
for (const [c, sl, w] of [[1, 0, 0], [1, 1, 5e3], [1, 1, 3e4], [1, 3, 3e4], [2, 0, 3e4], [1, 2, 3e4], [1, 3, 3e4], [1, 4, 3e4], [2, 0, 3e4], [1, 0, 3e4], [0, 0, 3e4], [1, 5, 3e4]]) {
  wait(w);
  await call('/api/robots/win', { hash: a, chapter: c, slot: sl });
}
await call('/api/robots/win', { hash: H('no'), chapter: 1, slot: 0 });
// 戦績
for (const w of [1e3, 3e4, 3 * 3600e3]) {
  const r = await call('/api/battle/start', { mode: 'cpu', hash: a });
  wait(w);
  await call('/api/battle/end', { ticket: r.data.ticket, result: 'win' }, 'user00000002|b@x.jp');
  await call('/api/battle/end', { ticket: r.data.ticket, result: 'win' });
  await call('/api/battle/end', { ticket: r.data.ticket, result: 'win' });
}
await call('/api/battle/start', { mode: 'cpu', hash: a, partner: a });
await call('/api/battle/start', { mode: 'cpu', hash: a, partner: H('no') });
await call('/api/battle/start', { mode: 'cpu', hash: a, partner: h });
const roomB = (o = {}) => store.set('rooms/main', { battle: { id: 'abcd12', p: ['user00000001', 'user00000002'], at: now, chars: { user00000001: { seed: a }, user00000002: { seed: h } }, ...o } });
const seen = (t) => store.set('rooms/main/players/user00000002', { seen: t });
const st = (x = {}) => call('/api/battle/start', { mode: 'room', hash: a, battle: 'abcd12', ...x });
await st();
roomB();
await st();
seen(now - 59e3);
await st({ hash: h });
await st({ battle: 'zz' });
await st({ battle: 'other1' });
await st({ partner: h });
const t = await st();
await st();
wait(25e3);
await call('/api/battle/end', { ticket: t.data.ticket, result: 'draw' });
roomB({ id: 'bbbb11' });
seen(now - 61e3);
await st({ battle: 'bbbb11' });
seen(now);
wait(61e3);
seen(now);
await st({ battle: 'bbbb11' });
roomB({ id: 'cccc11', p: ['user00000001', 'user00000001'] });
await st({ battle: 'cccc11' });
const u = store.get('users/user00000001');
store.set('users/user00000001', { ...u, recDay: new Date(now + 9 * 3600e3).toISOString().slice(0, 10), recCount: 300 });
const z = await call('/api/battle/start', { mode: 'cpu', hash: a });
wait(3e4);
await call('/api/battle/end', { ticket: z.data.ticket, result: 'lose' });
// ニックネーム・ランキング・だれかのロボ
for (const n of ['たろう', '', 'ながいながいながいなまえです', '09012345678', 'a@b.jp', 5, 'ロボずき']) await call('/api/profile', { nickname: n });
await call('/api/profile', { nickname: 'はなこ' }, 'many|m@x.jp');
await call('/api/ranking', {});
await call('/api/ranking', {}, 'n|n@x.jp');
await call('/api/profile', { nickname: 'あとから' }, 'n|n@x.jp');
await call('/api/ranking', {}, 'n|n@x.jp');
wait(61e3);
await call('/api/ranking', {}, 'n|n@x.jp');
for (let i = 0; i < 40; i++) await call('/api/rival', {}, i % 2 ? 'user00000001|a@x.jp' : 'many|m@x.jp');
store.delete('meta/migrations');
fs.writeFileSync(out, JSON.stringify({ log, calls, opts: { ...api.opts, secrets: api.opts.secrets.length }, store: [...store].sort((x, y) => (x[0] < y[0] ? -1 : 1)) }, null, 1));
process.exit(0);
