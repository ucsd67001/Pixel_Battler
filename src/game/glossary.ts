// 慣れるまで分かりにくい言葉の説明（タップ・マウスを重ねると、吹き出しで出る）。
// メインの遊び手は小学6年生。小学校で習う漢字だけで書く（npm run check:kanji が見張る）。
// 数字は battle.ts・stats.ts の決まりと合わせる。決まりを変えたら、ここも直す。

import type { Element, Trait } from './types';
import { ELEMENT_INFO, TRAIT_TABLE, matchup } from './data';
import { GUARD_HEAL, MAX_ROUND } from './battle';

export interface Tip {
  title: string;
  body: string;
}

export const GLOSSARY = {
  rank: {
    title: 'ランク（S・A・B・C）',
    body: 'ロボの強さ（総合力）。S がいちばん強く、A・B・C の順。写真で決まり、同じ写真ならいつも同じ。C でも、属性の相性や技の使い方しだいで S に勝てる。',
  },
  level: {
    title: 'レベル（Lv）',
    body: 'ストーリーで勝つと経験値がたまり、レベルが上がる（いちばん上は Lv99）。経験値は、手下に勝つと 10、ボスに勝つと 20。自分より5レベル以上 低い敵だと半分、10レベル以上 低い敵だと 2 だけ。ストーリーのバトルでは、1レベルごとに HP・SP・こうげき・ぼうぎょが 3% ずつ強くなる。負けても下がらない。ふたりで対戦と、コンピュータと対戦は、みんな Lv1 の強さで戦う。',
  },
  hp: { title: 'HP（たいりょく）', body: '0 になると、たおれて負け。' },
  sp: {
    title: 'SP（スキルポイント）',
    body: 'スキルを使うためのポイント。自分の番が来るたびに 10 ずつたまる。ガード＆リペアすると、さらに +15。ストーリーでは、レベルが上がると、たまる量も使う量も同じ割合で多くなる。',
  },
  atk: { title: 'こうげき', body: '大きいほど、相手にあたえるダメージが大きくなる。' },
  def: { title: 'ぼうぎょ', body: '大きいほど、相手から受けるダメージが小さくなる。' },
  gauge: {
    title: '必殺ゲージ',
    body: 'こうげきを当てたとき・ダメージを受けたとき・ガード＆リペアしたときにたまる。100%（MAX）になると、必殺技が使える。',
  },
  form: { title: '体の形', body: '人型・けもの型・空中型の三つ。見た目と動きが変わるだけで、強さには関係しない。' },
  trait: { title: '特性', body: 'バトルのあいだ、ずっと自動で効いている、とくべつな力。' },
  skill: {
    title: 'スキル',
    body: 'SP を使って出す、とくべつな技。一度使うと、何ターンか休まないと次が使えない。',
  },
  ult: {
    title: '必殺技',
    body: '必殺ゲージが MAX のときだけ使える、いちばん強い技。ガードされても、半分は当たる。',
  },
  itemRank: {
    title: 'アイテムのランク（S・A・B・C）',
    body: 'アイテムの強さ。S がいちばん強く、持ち味が少し大きい。写真で決まり、同じ写真ならいつも同じ。',
  },
  itemPerk: {
    title: '持ち味',
    body: 'アイテムを持ったロボに、バトルのあいだ ずっと効く力。種類ごとにちがう。武器か防具のどれか一つだけ持てる。',
  },
  fusion: {
    title: '合体',
    body: 'ガレージの別のロボを、このバトルのあいだだけ合体させる。相手のロボは なくならない。数字が増えて、必殺技と特性は相手のものに変わる。2体の相性（★）で、増え方がちがう。アイテムと合体は、どちらか一つだけ。',
  },
  fusionStars: {
    title: '相性（★）',
    body: '2体の組み合わせで決まる。属性と形の組み合わせのほかに、ためしてみるまで分からない「かくれた相性」もある。同じ2体でも、どちらをベースにするかで変わる。',
  },
  scan: {
    title: 'SCAN（スキャン）',
    body: 'AI が写真の中から見つけた、いちばん目立つもの。ロボは、これをもとに生まれた。',
  },
  guard: {
    title: 'ガード＆リペア',
    body: `次の自分の番まで、受けるダメージが6割へる。HP も最大の${Math.round(GUARD_HEAL * 100)}%回復し、SP も +15 たまる。ただし、2回続けて使うと、2回目は ダメージがへらず、回復もしない（SP だけ たまる）。`,
  },
  counter: {
    title: 'カウンターの構え',
    body: '次にこうげきされたら、ダメージを半分にして、1.7倍のパワーでやり返す。',
  },
  round: {
    title: 'ラウンド',
    body: `自分と相手が一回ずつ動くと、一ラウンド。${MAX_ROUND}ラウンドまでに決着がつかなければ、残りHPの割合が多いほうの勝ち。`,
  },
  buff: {
    title: 'アップ・ダウン',
    body: 'スキルで、こうげきやぼうぎょが上がったり下がったりしている。3ターンたつと、もとにもどる。',
  },
} satisfies Record<string, Tip>;

/** 属性の説明：どれに強くて、どれに弱いか */
export function elementTip(e: Element): Tip {
  const { strong, weak } = matchup(e);
  const name = (x: Element) => `「${ELEMENT_INFO[x].label}」`;
  const parts = [`${name(e)}の属性。`];
  if (strong.length) parts.push(`${strong.map(name).join('')}に強い（ダメージ1.3倍）。`);
  if (weak.length) parts.push(`${weak.map(name).join('')}に弱い（ダメージ0.77倍）。`);
  if (e === 'light' || e === 'dark') parts.push('光と夜は、おたがいに強い。');
  else parts.push('水は火に、火は風に、風は地に、地は水に強い。');
  return { title: '属性', body: parts.join('') };
}

/** 特性の説明：その特性の効き目 */
export function traitTip(t: Trait): Tip {
  return { title: `特性：${TRAIT_TABLE[t].label}`, body: `${GLOSSARY.trait.body}${TRAIT_TABLE[t].effect}。` };
}
