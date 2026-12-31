// 前のコードと、いまのコードが「同じ動きか」を確かめる（リファクタリングのとき。npm run check:same）
//   npm run check:same              … 前のコミット（HEAD）と、いまの作業中のファイルを比べる
//   npm run check:same -- <版>      … その版（コミットの番号など）と比べる
//   npm run check:same -- --api     … サーバーの窓口だけ（数秒）。--sim なら、勝率だけ（約30秒）
//
// ① 窓口：本物の Firebase と OpenAI の代わりの模型（compare/）に、同じ頼みを送り、答えと、残ったデータを比べる
// ② 勝率：さいころを固定して、sim と tune:minions（4つの章）の出す表を比べる
// 遊びの決まりをわざと変えたときは、ちがいが出てよい（変えた所だけがちがうかを見る）。
// 画面・本物の Firestore の決まり（firestore.rules）・本物の AI は、これでは確かめられない。

import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(HERE);
const args = process.argv.slice(2);
const flags = args.filter((a) => a.startsWith('--'));
const unknown = flags.find((f) => f !== '--api' && f !== '--sim');
if (unknown) throw new Error(`知らない指定です：${unknown}`);
const ref = args.find((a) => !a.startsWith('--')) ?? 'HEAD';
const all = !flags.length;
const TUNE_CHAPTERS = [1, 9, 17, 22];

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-compare-'));
const old = path.join(tmp, 'old');
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const short = (x) => String(JSON.stringify(x)).slice(0, 300);

/** 走らせて、出した文を返す。失敗したら止める */
function run(argv) {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, argv, { cwd: ROOT });
    let out = '';
    let err = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('error', reject);
    p.on('close', (code) => (code ? reject(new Error(`${path.basename(argv.at(-1))} が失敗：${err.slice(-1500)}`)) : resolve(out)));
  });
}

async function api(root, name) {
  const fake = path.join(HERE, 'compare', 'fake-firebase.js');
  const bundle = path.join(tmp, `${name}.cjs`);
  const out = path.join(tmp, `${name}.json`);
  await build({
    entryPoints: [path.join(root, 'functions/src/index.ts')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile: bundle,
    logLevel: 'error',
    nodePaths: [path.join(ROOT, 'node_modules')],
    alias: {
      'firebase-admin/firestore': path.join(HERE, 'compare', 'fake-firestore.js'),
      'firebase-admin/app': fake,
      'firebase-admin/auth': fake,
      'firebase-functions/v2/https': fake,
      'firebase-functions/params': fake,
    },
  });
  await run([path.join(HERE, 'compare', 'api.mjs'), bundle, out]);
  return JSON.parse(fs.readFileSync(out, 'utf8'));
}

async function checkApi() {
  const [a, b] = await Promise.all([api(old, 'before'), api(ROOT, 'after')]);
  const bad = a.log.map((l, i) => [l, b.log[i]]).filter(([x, y]) => !same(x, y));
  for (const [x, y] of bad.slice(0, 5)) console.log(`  ちがう答え ${x[0]} ${x[1]}\n    前 ${short(x[3])}\n    後 ${short(y?.[3])}`);
  const after = new Map(b.store);
  const before = new Map(a.store);
  const docs = [...new Set([...before.keys(), ...after.keys()])].filter((k) => !same(before.get(k), after.get(k)));
  for (const k of docs.slice(0, 5)) console.log(`  ちがうデータ ${k}\n    前 ${short(before.get(k))}\n    後 ${short(after.get(k))}`);
  const ai = same(a.calls, b.calls);
  const opts = same(a.opts, b.opts);
  const ok = !bad.length && a.log.length === b.log.length && !docs.length && ai && opts;
  console.log(
    `窓口：${ok ? '同じ' : 'ちがう'}（頼み${a.log.length}件のうち ちがう答え${bad.length}件・データ${before.size}枚のうち ちがうもの${docs.length}枚・AI への頼み ${ai ? '同じ' : 'ちがう'}・窓口の設定 ${opts ? '同じ' : 'ちがう'}）`,
  );
  return ok;
}

async function checkSim() {
  const seeded = (root, file, ...rest) =>
    run(['--require', path.join(HERE, 'compare', 'seed.cjs'), '--import', 'tsx', path.join(root, 'scripts', file), ...rest]);
  const jobs = [['勝率の表（sim）', 'sim.ts'], ...TUNE_CHAPTERS.map((c) => [`${c}章の強さ合わせ`, 'tune-minions.ts', String(c)])];
  const oks = await Promise.all(
    jobs.map(async ([label, ...job]) => {
      const [a, b] = (await Promise.all([seeded(old, ...job), seeded(ROOT, ...job)])).map((t) => t.split('\n'));
      const n = Math.max(a.length, b.length);
      const bad = Array.from({ length: n }, (_, i) => i).filter((i) => a[i] !== b[i]);
      console.log(`${label}：${bad.length ? `${bad.length}行ちがう` : `同じ（${n}行）`}`);
      for (const i of bad.slice(0, 4)) console.log(`    前 ${(a[i] ?? '（なし）').slice(0, 160)}\n    後 ${(b[i] ?? '（なし）').slice(0, 160)}`);
      return !bad.length;
    }),
  );
  return oks.every(Boolean);
}

try {
  // 前のコードを、別の場所に取り出す（作業中のファイルにはさわらない）
  fs.mkdirSync(old);
  execFileSync('git', ['archive', '--format=tar', '-o', path.join(tmp, 'old.tar'), ref, 'functions', 'server', 'src', 'scripts'], { cwd: ROOT });
  execFileSync('tar', ['-xf', '../old.tar'], { cwd: old });
  console.log(`${ref} と、いまのファイルを比べます`);
  const oks = await Promise.all([all || flags.includes('--api') ? checkApi() : true, all || flags.includes('--sim') ? checkSim() : true]);
  if (!oks.every(Boolean)) process.exitCode = 1;
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
