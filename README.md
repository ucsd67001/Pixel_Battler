# ピクセル・バトラー（PIXEL BATTLER）

（はじめの仮の名前は SNAPGEAR。手元のフォルダは、2026-11-22 に `C:\Users\ucsd6\dev\snapgear` から、デスクトップの `pixelbattler` に移した）

写真を読み込むと、その写真の「いちばん特徴的なもの」をもとに SD ロボが生まれ、コマンドで戦うブラウザゲーム。
バーコードバトラーの「読み込んで、生まれて、戦う」を、3D と演出で今風にしたもの。**ストーリー**（章ごとの5連戦。勝つとロボが育つ）のほか、コンピュータの敵（9体）や、ほかの人が作ったロボ（だれかのロボ）と戦う「コンピュータと対戦」、ふたりで対戦がある。

ゲームの考え方と作りのまとめは **[docs/DESIGN.md](docs/DESIGN.md)**。ストーリーとレベルを決めたいきさつと、手下の一覧は **[docs/STORY.md](docs/STORY.md)**。アイテム（武器と防具）の設計と作った段階は **[docs/ITEMS.md](docs/ITEMS.md)**。

## 動かし方（PC）

```powershell
cd C:\Users\ucsd6\OneDrive\デスクトップ\pixelbattler; npm run dev
```

ブラウザで http://localhost:5180 を開く。止めるときはターミナルで Ctrl+C。

- **AIの鍵**：`.env` の `KEY_ENV_FILE` が、GEMu の `.env` を指している（鍵そのものはこのフォルダに置かない）。鍵が見つからないときは、写真の色だけからロボを作る（遊べなくはならない）
- **モデル**：既定は `gpt-6-luna`。画像を読めなかったら `gpt-4.1-mini` に切り替える。`.env` に `GAME_MODEL=...` で替えられる
- **同じ写真なら同じロボ**：AIの答えは `.cache/specs/` に写真の印（ハッシュ）ごとに残す。数値は印から機械で決める
- 同じ Wi-Fi のスマホから試すとき：`npm run dev -- --host` で起動し、表示される Network の URL を開く
- 手元では、ログインなしで写真から作れる（ログインと回数の上限は Firebase の上だけ）
- 手元で「ふたりで対戦」を試すとき：URL に `?localroom` を付けて、同じブラウザの二つのタブで開く（開発中だけ）

## Firebase に載せる（Hosting ＋ Cloud Functions）

**公開されている場所：https://pixelbattler.web.app**（2026-11-22 から。Hosting のサイト名 `pixelbattler`。`pixel-battler` はほかの人のプロジェクトが使っていた）。前の https://pixel-battler-gemu.web.app は、新しい場所へ転送するだけ（`hosting-redirect/`）。Google ログインの窓は `pixelbattler.web.app/__/auth/handler` を通す（`.env` の `VITE_FIREBASE_AUTH_DOMAIN=pixelbattler.web.app`。Google Cloud の OAuth クライアントに、この転送先を足してある）。前のサイトは念のため残す

- プロジェクト：`pixel-battler-gemu`（表示名 Pixel Battler。`pixel-battler` は使われていた）。料金プランは Blaze（従量課金）
- **画面**は Hosting、**写真を読む窓口**は Cloud Functions の `api`（東京 asia-northeast1）。同じドメインの `/api/**` が `api` に届く（`firebase.json` の rewrites）
- **ブラウザの取り置き**（`firebase.json` の headers。2026-11-26 から）：ページ（index.html など）は毎回新しいかを確かめる（`no-cache`）。名前に印の入った `assets/` のファイルは、1年取っておく。前は1時間取っておかれ、出したあとスマホで古い画面のままのことがあった
- **鍵**は Secret Manager：`OPENAI_API_KEY`（OpenAI の鍵）と `ALLOWED_EMAILS`（家族の Gmail。カンマ区切り。家族は作れる回数が多い）と `HIDDEN_RULE`（開発者だけが知る決まり。中身はここにも書かない）。**どれもリポジトリに書かない**
- **ログイン**：**遊ぶのは Google でログインしてから**（2026-11-23 から。タイトルだけはログインなしで見られる）。**Google のアカウントならだれでも使える**（2026-11-22 から。それまでは家族だけ）
- **歯止め**（`functions/src/store.ts`）：家族は一人一日30回、家族以外は一人一日10回、家族以外の全員を合わせて一日200回。同じ写真の2回目からは、取っておいた設計図を返すので数えない。OpenAI の側にも、使える金額の上限を置いてある
- **ふたりで対戦**：Firestore の `rooms/main`（バトル）と `rooms/main/players/{uid}`（部屋にいる人。一人一枚）と `rooms/main/moves`（選んだ技）。ログインした人ならだれでも使えるが、ほかの人の分は書きかえられない（`firestore.rules`）。知らない人とも会うので、出すのはロボの名前だけ。写真は部屋に送らない
- **ガレージ**（一人30体まで。家族は100体まで。上限は `/api/garage` でサーバーに聞く）：ログインしているときは Firestore の `users/{uid}/robots/{写真の印}`（ほかのスマホでも同じ）。入れるのはサーバー（`/api/robots`。数字はサーバーが計算し直す＝`server/garage.ts`）、見る・消すのは本人だけ。ログインしていないときは、このスマホの中（localStorage）。ログインしたとき、このスマホのロボを一度だけクラウドへ移す。ガレージがいっぱいなら、AI に読ませる前に止める（409）。手元（npm run dev）では、いつもこのスマホの中
- **同じ写真なら同じロボ**：Firebase の上では、設計図を Firestore の `specs/` に取っておく（画面から Firestore は読めない＝`firestore.rules`）
- 画面用の Firebase の接続設定は `.env` の `VITE_FIREBASE_*`（`.env.example` に名前）

```powershell
cd C:\Users\ucsd6\OneDrive\デスクトップ\pixelbattler; npm run deploy
```

（画面を作る → 窓口を一つのファイルにまとめる（`functions/lib/`）→ `firebase deploy`）

家族を足すとき（今のアドレスも含めて、全部をカンマ区切りで入れ直す。入れたら `npm run deploy`。⚠️ 出し直さないと効かない）：

```powershell
cd C:\Users\ucsd6\OneDrive\デスクトップ\pixelbattler; firebase functions:secrets:set ALLOWED_EMAILS --project pixel-battler-gemu
```

## ロリポップ！デプロイナウにも置く（2026-12-01。デプロイナウコンテストのため）

デプロイナウに置けるのは、画面のファイル（HTML・JS など）だけ。そこで、**画面のコピーだけをデプロイナウに置き、サーバー・データ・ログインはいまの Firebase を使う**。入口が2つになるが、中身は同じ（ログインしていれば、どちらから入っても同じガレージ）。

- `npm run build:deploynow` で `dist-deploynow/` を作る。この画面は、サーバーを `https://pixelbattler.web.app/api/...` に呼びに行く（`src/lib/api.ts` の `API_BASE`）。できた `dist-deploynow/` の中身を、デプロイナウの画面に置く（静的サイト）
- サーバーは、`*.lolipop-now.app` と手元（`localhost`）からの呼び出しを許す（`functions/src/index.ts` の `CROSS_ORIGINS`）。ほかの場所には許さない
- Google ログインは、Firebase の Authentication の「承認済みドメイン」に、デプロイナウの住所を足しておく（持ち主が画面で足す）
- ⚠️ 直したものを出すときは、**両方に出す**（Firebase は `npm run deploy`、デプロイナウは `npm run build:deploynow` のあと置き直す）。片方だけ古いと、サーバーと合わなくなることがある
- ⚠️ コンテストの審査が終わるまで、デプロイナウの画面を消したり非公開にしたりしない（応募が無効になる）
- ログインしていないときのロボ（このスマホの中）と消音の設定は、入口ごとに別になる
- 手元で試す：`npm run build:deploynow` のあと `npx vite preview --mode deploynow --outDir dist-deploynow --port 5190`（`.claude/launch.json` の `deploynow`）

## 遊び方

1. 「写真から作る」で写真を選ぶ → AIが写真を読み、ロボの姿・属性・能力の傾向・スキル・必殺技を決める
2. 「ストーリー」で章を選び、5体の敵と続けて戦う（5体目がボス）。勝ったロボに経験値が入り、レベルが上がる（Lv99 まで。成長はストーリーの中だけ）。章の画面に、有利な属性が出る
3. 「コンピュータと対戦」では、9体のどれかか、ほかの人が作ったロボ（だれかのロボ。持ち主と写真は出さない）が半分ずつ出てくる。みんな Lv1 の強さで戦う（くわしくは docs/DESIGN.md）
4. 自分の番に、四つのコマンドから選ぶ

| コマンド | 中身 |
|---|---|
| アタック | ふつうのこうげき。必殺ゲージがたまる |
| ガード＆リペア | 次の自分の番まで、受けるダメージが6割減。最大HPの8%回復。SP+15・ゲージ+10。2回続けると、ダメージがへらず、回復もしない（2027-01-02 から） |
| スキル | SPを使う。ロボごとに9種類のどれか（強打・連打・ドレイン・ブレイク・回復・パワーアップ・ガードアップ・のろい・カウンター）。使ったあと休みがある |
| 必殺技 | 必殺ゲージが MAX のときだけ。3倍のパワー・カットインつき。5種類の型（ビーム・スラッシュ・流星・大ばくはつ・ラッシュ） |

ほかに、**特性**（常に効く能力・10種類）と、**属性**（地・水・火・風の4すくみ＝水は火に、火は風に、風は地に、地は水に強い。光と夜はお互いに強い）がある。

## 作り

| 場所 | 中身 |
|---|---|
| `server/analyze.ts` | 写真を OpenAI に読ませて、設計図（JSON）を受け取る。**Firebase の Cloud Functions に移すときは、ここをそのまま呼ぶ** |
| `server/items.ts` | 写真を OpenAI に読ませて、アイテム（武器か防具）の設計図を受け取る（2026-11-25） |
| `server/garage.ts`・`server/rival.ts` | ガレージに入れるロボをサーバーで組み立て直す・勝ちの知らせを確かめる／だれかのロボとして送る形にする |
| `vite.config.ts` | 開発サーバーに `/api/health`・`/api/analyze`・`/api/items`・`/api/fix-text`・`/api/rival`・`/api/ranking` を足している（鍵の読み込みもここ）。本番のファイルは、変わりにくい部品（3D・Firebase・React）を別のファイルに分ける |
| `server/common.ts` | ロボとアイテムの両方が使う部品（OpenAI の呼び方・写真の形の確かめ・取り置きの形） |
| `functions/src/index.ts` | Firebase の窓口の入り口。ログインを確かめて、窓口の表（`/api/` のあとの名前 → 中身）から呼ぶ。`route.ts`＝窓口の形、`store.ts`＝Firestore の置き場所・設計図の取り置き・一日の回数 |
| `functions/src/routes/` | 窓口の中身。`make.ts`＝写真から作る（`analyze`・`items`）、`robots.ts`＝ガレージのロボ（`robots`・`robots/fix`・`robots/equip`・`robots/win`・`garage`）、`battle.ts`＝戦績（`battle/start`・`battle/end`）、`others.ts`＝みんなのロボと戦績（`rival`・`ranking`・`profile`） |
| `src/lib/` | `firebase.ts`＝Google ログイン、`api.ts`＝サーバーの窓口を呼ぶ（ログインの印を付ける `postApi`）、`local.ts`＝このスマホの中の読み書き、`screens.ts`＝画面の行き来とスマホの「もどる」、`feed.ts`＝クラウドの一覧を画面をまたいで使い回す、`sfx.ts`＝効果音 |
| `src/game/` | ゲームの決まり（画面と切り離した計算）。`battle.ts`＝バトル、`stats.ts`＝数値、`data.ts`＝スキル・特性・属性の表、`level.ts`＝レベルと経験値、`story.ts`＝章の中身、`progress.ts`＝ストーリーの進み具合（サーバーも使う）、`minions.ts`＝手下36体、`thinkers.ts`＝10章から先の人物、`cpu.ts`＝コンピュータの敵と考え方、`garage.ts`＝ガレージ、`player.ts`＝プレイヤーの記録（進み具合・戦績・ニックネーム）の読み書き、`clean.ts`＝届いた設計図を決まった形にそろえる部品、`record.ts`＝戦績の決まり、`profile.ts`＝ニックネームの決まり、`ranking.ts`＝ランキングの並べ方、`items.ts`＝アイテム（武器と防具）の種類・持ち味・強さ（どれもサーバーも使う）、`itemBox.ts`＝アイテムの置き場 |
| `src/three/` | 3D。`robot.ts`＝部品を組むロボとポーズ、`stage.ts`＝バトル場と演出、`effects.ts`＝光・ビーム・斬撃 |
| `src/ui/` | 画面（タイトル・あそびかた・マイページ・ランキング・作成・ガレージ・アイテムの置き場・ストーリー・バトル・部屋）と、スマホのメニュー（`NavMenu.tsx`）・画面を出せないときの案内（`ErrorBoundary.tsx`）・いくつかの画面で使う小さな部品（`parts.tsx`） |
| `scripts/` | `sim.ts`＝釣り合いの確かめ（`npm run sim`）、`tune-minions.ts`＝手下の強さ合わせ（`npm run tune:minions`）、`battle-lib.ts`＝その二つの共通の部品、`check-kanji.mjs`＝習わない漢字の点検、`compare.mjs`（と `compare/`）＝前のコミットといまのファイルが同じ動きかを、サーバーの窓口と勝率で比べる（`npm run check:same`。約30秒）、`make-icons.mjs`＝ファビコンの PNG とシェアの画像（`public/og.png`）を作る（`npm run icons`。`npm run dev` を起こしてから） |

### 決めたこと

- **AIには選ばせるだけ、数字は機械が決める**：AIが選ぶのは名前・見た目の部品・色・属性・スキルの種類・能力の傾向（1〜5）。HP・攻撃などの数値とスキルの威力は、写真の印と表から機械で決める（強すぎるロボが出ないように）
- **プラモ方式の3D**：部品（頭6種・胴3・腕3・脚3・背中5・武器7）を組み合わせて色を塗る。もとの武器・腕の刃・背中の大砲は外して見せ、写真から作ったアイテム（武器と防具）を持たせると、それを持って戦う（`src/game/items.ts`・`src/three/itemModel.ts`）。関節（骨組み）を持っているので、ポーズで動かせる
- **体の形は三つ**：人型（humanoid）・四つ足の獣型（beast）・浮遊型（floater）。AIが写真のモチーフに合わせて選ぶ。どの形も頭を大きくした SD の比率。体の形はステータスに影響しない（見た目と動きだけ）
- **ランク**：総合力が写真ごとに ±8% ゆれる（S/A/B/C）。バーコードバトラーの「強いバーコード」の楽しみ
- 釣り合い（2026-11-23）：コンピュータの敵へのランダムなロボの勝率 約50%（敵ごとに 47〜53%）・1戦あたり約17行動・必殺技は1戦に約3回。ストーリーの通しの遊び方も `npm run sim` で確かめる

## これから（MVPの先）

- ストーリーの23章から先・節目のごほうび（docs/STORY.md の「まだ決めていないこと」）
- アイテム（武器と防具。docs/ITEMS.md。2026-11-25 に決めた。段階1（決まりと数字）・段階2（写真から作る）・段階3（アイテムの置き場）・段階4（持たせる・3D の見た目）・段階5（バトルで使う。つえは魔法）まで作った）
- 合体（ロボどうしを、そのバトルのあいだだけ合体させる。docs/FUSION.md。2026-11-29 に決めた。段階5（演出）まで、すべて作った）
- 写真から3Dモデルを作るサービスとの組み合わせ（見た目の自由度を上げる）

## 小学6年生向けの言葉

メインの遊び手は小学6年生。画面の言葉・ロボの名前・技名は、**小学校で習う漢字（1026字）だけ**で書き、ほかはひらがな・カタカナにする。

- 字の表：`src/game/kanji.ts`（学年別漢字配当表）
- 画面の言葉の点検：`npm run check:kanji`（コメントとAIへの指示は数えない）
- AIが作る名前：指示に書いたうえで、習わない漢字が入っていたら、その字を名指しして一度だけ作り直す（`server/analyze.ts`）
- 指示を大きく変えたら、`server/analyze.ts` の `CACHE_VERSION` を上げる（同じ写真でも、前の指示の設計図を返さないため）
