// Firestore の小さな模型（サーバーの窓口が使う分だけ。本物にはつながらない）
const store = new Map(); // path -> data
const clone = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
class Sent { constructor(k, n) { this.k = k; this.n = n; } }
export const FieldValue = { serverTimestamp: () => new Sent('ts'), increment: (n) => new Sent('inc', n), delete: () => new Sent('del') };
const apply = (cur, k, v, merge) => {
  if (v === undefined) return;
  if (v instanceof Sent) { if (v.k === 'del') delete cur[k]; else if (v.k === 'inc') cur[k] = (Number(cur[k]) || 0) + v.n; else cur[k] = 'TS'; return; }
  if (merge && v && typeof v === 'object' && !Array.isArray(v)) { if (!cur[k] || typeof cur[k] !== 'object') cur[k] = {}; for (const [a, b] of Object.entries(v)) apply(cur[k], a, b, true); return; }
  if (v && typeof v === 'object' && !Array.isArray(v)) { cur[k] = {}; for (const [a, b] of Object.entries(v)) apply(cur[k], a, b, false); return; }
  cur[k] = clone(v);
};
const get = (o, p) => p.split('.').reduce((a, k) => a?.[k], o);
class Snap { constructor(ref, d) { this.ref = ref; this.id = ref.id; this._d = d; this.exists = d !== undefined; } data() { return clone(this._d); } }
class Doc {
  constructor(path) { this.path = path; this.id = path.split('/').pop(); }
  get parent() { return new Col(this.path.split('/').slice(0, -1).join('/')); }
  collection(n) { return new Col(this.path + '/' + n); }
  async get() { return new Snap(this, store.get(this.path)); }
  async set(d, o) { const cur = o?.merge ? clone(store.get(this.path)) ?? {} : {}; for (const [k, v] of Object.entries(d)) apply(cur, k, v, !!o?.merge); store.set(this.path, cur); }
  async create(d) { if (store.has(this.path)) throw new Error('ALREADY_EXISTS'); await this.set(d); }
  async update(d) { if (!store.has(this.path)) throw new Error('NOT_FOUND'); const cur = clone(store.get(this.path)); for (const [k, v] of Object.entries(d)) { const ps = k.split('.'); let o = cur; for (const p of ps.slice(0, -1)) o = o[p] ??= {}; apply(o, ps.at(-1), v, false); } store.set(this.path, cur); }
  async delete() { store.delete(this.path); }
}
class Q {
  constructor(match) { this.m = match; this.f = []; }
  _c(f) { const q = new Q(this.m); q.f = [...this.f, f]; return q; }
  select(...fs) { return this._c((l) => l.map(([p, d]) => [p, fs.length ? Object.fromEntries(fs.filter((k) => d[k] !== undefined).map((k) => [k, d[k]])) : {}])); }
  limit(n) { return this._c((l) => l.slice(0, n)); }
  orderBy(k, dir) { return this._c((l) => l.filter(([, d]) => get(d, k) !== undefined).sort((a, b) => (dir === 'desc' ? -1 : 1) * (get(a[1], k) - get(b[1], k)))); }
  where(k, op, v) { return this._c((l) => l.filter(([, d]) => (op === '>' ? get(d, k) > v : get(d, k) === v))); }
  async get() { let l = [...store].filter(([p]) => this.m(p)).sort((a, b) => (a[0] < b[0] ? -1 : 1)); for (const f of this.f) l = f(l); const docs = l.map(([p, d]) => new Snap(new Doc(p), d)); return { docs, size: docs.length, empty: !docs.length, forEach: (f) => docs.forEach(f) }; }
}
class Col extends Q {
  constructor(path) { super((p) => p.startsWith(path + '/') && p.split('/').length === path.split('/').length + 1); this.path = path; }
  get parent() { const ps = this.path.split('/'); return ps.length > 1 ? new Doc(ps.slice(0, -1).join('/')) : null; }
  doc(id) { if (!id) throw new Error('empty id'); return new Doc(this.path + '/' + id); }
}
const db = {
  settings() {}, collection: (n) => new Col(n), collectionGroup: (n) => new Q((p) => p.split('/').at(-2) === n),
  async runTransaction(f) { const w = []; const tx = { get: (r) => r.get(), set: (r, ...a) => (w.push(() => r.set(...a)), tx), update: (r, ...a) => (w.push(() => r.update(...a)), tx), delete: (r) => (w.push(() => r.delete()), tx), create: (r, ...a) => (w.push(() => r.create(...a)), tx) }; const out = await f(tx); for (const x of w) await x(); return out; },
};
export const getFirestore = () => db;
globalThis.__store = store;
