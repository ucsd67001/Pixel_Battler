import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import type { Character, Stats } from '../game/types';
import type { Garage } from '../game/garage';
import type { ItemBox } from '../game/itemBox';
import { ELEMENT_INFO, TRAIT_TABLE, ULT_TABLE } from '../game/data';
import { atLevel, levelOf } from '../game/level';
import { STAR_LABEL, canFuse } from '../game/fusion';
import { buildFighter, partnerOf, readLoadout, saveLoadout, type Loadout, type LoadoutMode } from '../game/loadout';
import { GLOSSARY } from '../game/glossary';
import { ItemSlot } from './ItemSlot';
import { Term } from './Term';

// 戦う前の「どうやって戦う？」（2026-11-29。docs/FUSION.md の段階2）。そのまま・アイテム・合体から一つ選ぶ。
// ガレージ・コンピュータと対戦・ストーリーの、ロボを選ぶ画面（Hangar）で使う。
// story のときは、合体の数字を、2体それぞれのレベルの数字で見せる（ストーリーのバトルと同じ）

const MODES: { mode: LoadoutMode; label: string }[] = [
  { mode: 'none', label: 'そのまま' },
  { mode: 'item', label: 'アイテム' },
  { mode: 'fusion', label: '合体' },
];

const STAT_ROWS: { key: keyof Stats; label: string }[] = [
  { key: 'hp', label: 'HP' },
  { key: 'sp', label: 'SP' },
  { key: 'atk', label: 'こうげき' },
  { key: 'def', label: 'ぼうぎょ' },
];

/** 選んでいる選び方と、その姿（Hangar が 3D とボタンに使う） */
export function useLoadout(sel: Character | null, list: Character[], arm: (c: Character) => Character, story: boolean) {
  const [loadout, setLoadoutState] = useState<Loadout>({ mode: 'none' });
  const seed = sel?.seed;
  useEffect(() => {
    if (sel) setLoadoutState(readLoadout(sel));
    // ロボを選びかえたときだけ読みなおす
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed]);
  const setLoadout = (l: Loadout) => {
    setLoadoutState(l);
    if (sel) saveLoadout(sel, l);
  };
  // 合体の相手が決まっていなければ、ほかのロボの先頭を相手にする
  const others = useMemo(() => (sel ? list.filter((x) => canFuse(sel, x)) : []), [sel, list]);
  const partner = sel ? partnerOf(sel, loadout, list) ?? (loadout.mode === 'fusion' ? others[0] : undefined) : undefined;
  const effective: Loadout = loadout.mode === 'fusion' ? { mode: 'fusion', partner: partner?.seed } : loadout;
  const fighter = sel ? buildFighter(sel, effective, list, arm, story) : null;
  return { loadout: effective, setLoadout, partner, others, fighter };
}

export function BattlePrep({
  sel,
  garage,
  box,
  prep,
  story,
}: {
  sel: Character;
  garage: Garage;
  box: ItemBox;
  prep: ReturnType<typeof useLoadout>;
  story: boolean;
}) {
  const { loadout, setLoadout, partner, others, fighter } = prep;
  const pick = (mode: LoadoutMode) => setLoadout({ mode, partner: mode === 'fusion' ? partner?.seed ?? others[0]?.seed : loadout.partner });

  return (
    <div className="prep">
      <div className="prep-head">どうやって戦う？</div>
      <div className="prep-modes">
        {MODES.map((m) => (
          <button
            key={m.mode}
            className={`prep-mode${loadout.mode === m.mode ? ' on' : ''}`}
            disabled={m.mode === 'fusion' && !others.length}
            onClick={() => pick(m.mode)}
          >
            {m.label}
          </button>
        ))}
      </div>
      {loadout.mode === 'none' && (
        <div className="prep-note">
          {sel.itemSeed ? '持たせているアイテムは使わずに、' : ''}
          {sel.spec.name}だけで戦います。
        </div>
      )}
      {loadout.mode === 'fusion' && !others.length && <div className="prep-note">ロボが2体いると、合体できます。</div>}
      {loadout.mode === 'item' && <ItemSlot c={sel} garage={garage} box={box} />}
      {loadout.mode === 'fusion' && partner && fighter?.fusion && (
        <FusionView
          base={story ? atLevel(sel, levelOf(sel)) : sel}
          partner={partner}
          fused={fighter}
          others={others}
          onPartner={(p) => setLoadout({ mode: 'fusion', partner: p.seed })}
        />
      )}
    </div>
  );
}

function FusionView({
  base,
  partner,
  fused,
  others,
  onPartner,
}: {
  base: Character; // ストーリーでは、そのレベルの数字にしたもの
  partner: Character;
  fused: Character;
  others: Character[];
  onPartner: (p: Character) => void;
}) {
  const f = fused.fusion!;
  // 増えた分を「レベルいくつ分」で見せる（4つの数字が3%増えると、1レベル上と同じくらい強くなる）
  const rate = STAT_ROWS.reduce((s, r) => s + f.gain[r.key] / Math.max(1, base.stats[r.key]), 0) / STAT_ROWS.length;
  const levels = Math.round(rate / 0.03);
  const u = fused.spec.ultimate;
  return (
    <div className="fusion">
      <div className="ab-tag">
        <Term tip={GLOSSARY.fusion}>合体の相手</Term>
      </div>
      <div className="fusion-pick">
        {others.map((c) => (
          <button
            key={c.seed}
            className={`roster-item${c.seed === partner.seed ? ' on' : ''}`}
            style={{ '--el': ELEMENT_INFO[c.spec.element].color } as CSSProperties}
            onClick={() => onPartner(c)}
          >
            {c.thumb ? <img src={c.thumb} alt="" /> : <span className="noimg" />}
            <span className="roster-name">
              {c.spec.name}
              <small>Lv{levelOf(c)}</small>
            </span>
          </button>
        ))}
      </div>
      <div className="fusion-result">
        <div className="fusion-name">
          <small>
            {base.spec.name} ＋ {partner.spec.name}
          </small>
          <b>{fused.spec.name}</b>
        </div>
        <div className={`fusion-stars stars-${f.stars}`}>
          <Term tip={GLOSSARY.fusionStars} mark={false}>
            <span className="stars-on">{'★'.repeat(f.stars)}</span>
            <span className="stars-off">{'★'.repeat(5 - f.stars)}</span> {STAR_LABEL[f.stars]}
          </Term>
        </div>
        {f.notes.map((n) => (
          <div key={n} className="fusion-note">
            {n}
          </div>
        ))}
        <div className="fusion-stats">
          {STAT_ROWS.map((r) => (
            <div key={r.key} className="fusion-stat">
              <span>{r.label}</span>
              <span>{base.stats[r.key]}</span>
              <span className="fusion-arrow">→</span>
              <b>{fused.stats[r.key]}</b>
              <span className="fusion-plus">+{f.gain[r.key]}</span>
            </div>
          ))}
        </div>
        <div className="fusion-level">
          {levels >= 1 ? `レベル 約${levels}つ分 強くなる` : 'レベル 1つ分より 少しだけ 強くなる'}
        </div>
        <div className="fusion-moves">
          <div>
            <span>必殺技</span>
            <b>{u.name}</b>
            <small>{ULT_TABLE[u.style].label}</small>
          </div>
          <div>
            <span>特性</span>
            <b>{TRAIT_TABLE[fused.spec.trait].label}</b>
            <small>{TRAIT_TABLE[fused.spec.trait].effect}</small>
          </div>
          <div>
            <span>スキル</span>
            <b>{fused.skill.name}</b>
            <small>{base.spec.name}のまま</small>
          </div>
        </div>
      </div>
    </div>
  );
}
