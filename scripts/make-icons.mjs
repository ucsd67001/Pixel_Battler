// ファビコンの PNG と、シェアしたときのタイトルの画像（og.png）を作る（2026-11-29）。
//   1. `npm run dev` を起こしておく（シェアの画像は、開発中だけの画面 ?showroom&og を撮る）
//   2. `npm run icons`（ポートがちがうときは `npm run icons -- 5181`）
// 画面を出さない Chrome（ヘッドレス）で撮る。Chrome が見つからないときは、CHROME に場所を入れる。
// できるもの（public/ に置く。ビルドすると dist/ に入る）：
//   apple-touch-icon.png（180）・icon-192.png・favicon-32.png … public/favicon.svg から
//   og.png（1200×630）… X などでシェアしたときに出る画像

import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// フォルダの名前に日本語が入っているので、fileURLToPath を使う（CLAUDE.md）
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pub = join(root, 'public');
const port = process.argv[2] ?? '5180';

const CANDIDATES = [
  process.env.CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
].filter(Boolean);
const chrome = CANDIDATES.find((p) => existsSync(p));
if (!chrome) {
  console.error('Chrome が見つかりません。CHROME に場所を入れてください');
  process.exit(1);
}

const work = mkdtempSync(join(tmpdir(), 'pb-icons-'));
function shot(url, out, w, h, extra = []) {
  execFileSync(
    chrome,
    [
      '--headless=new',
      '--hide-scrollbars',
      '--no-first-run',
      `--user-data-dir=${join(work, 'profile')}`,
      `--window-size=${w},${h}`,
      `--screenshot=${out}`,
      ...extra,
      url,
    ],
    { stdio: 'ignore', timeout: 60_000 },
  );
  console.log('できた', out.replace(root, '.'));
}

try {
  // ファビコン：SVG を、その大きさの PNG にする（まわりは透明）
  const svg = pathToFileURL(join(pub, 'favicon.svg')).href;
  const icons = [
    ['apple-touch-icon.png', 180],
    ['icon-192.png', 192],
    ['favicon-32.png', 32],
  ];
  for (const [name, size] of icons) {
    // 画面を出さない Chrome は、窓のはばに下限がある（小さくすると、絵の右はしだけが写る）。大きさは px で決める
    const page = join(work, `icon-${size}.html`);
    writeFileSync(page, `<!doctype html><html><body style="margin:0;background:transparent"><img src="${svg}" width="${size}" height="${size}" style="display:block"></body></html>`);
    shot(pathToFileURL(page).href, join(pub, name), size, size, ['--default-background-color=00000000', '--force-device-scale-factor=1']);
  }

  // シェアの画像：開発中の画面 ?showroom&og を撮る。3D とフォントを待つ
  shot(`http://localhost:${port}/?showroom&og`, join(pub, 'og.png'), 1200, 630, [
    '--force-device-scale-factor=1',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--virtual-time-budget=15000',
  ]);
} finally {
  rmSync(work, { recursive: true, force: true });
}
