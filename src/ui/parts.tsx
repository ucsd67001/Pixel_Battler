// いくつかの画面で使う、小さな部品

import type { CSSProperties } from 'react';
import type { Element, Rank } from '../game/types';
import { ELEMENT_INFO } from '../game/data';

/** 属性の小さな札（色つき） */
export function ElementChip({ e }: { e: Element }) {
  return (
    <span className="chip el" style={{ '--el': ELEMENT_INFO[e].color } as CSSProperties}>
      {ELEMENT_INFO[e].label}
    </span>
  );
}

/** ロボやアイテムを選ぶ列の、一つ分のボタン（ガレージ・部屋・合体の相手・アイテムの置き場） */
export function RosterItem({
  thumb,
  name,
  sub,
  rank,
  color,
  on,
  onClick,
}: {
  thumb?: string;
  name: string;
  sub?: string; // 名前の下の小さな字（レベル・アイテムの種類）
  rank?: Rank;
  color: string;
  on: boolean;
  onClick: () => void;
}) {
  return (
    <button className={`roster-item${on ? ' on' : ''}`} style={{ '--el': color } as CSSProperties} onClick={onClick}>
      {thumb ? <img src={thumb} alt="" /> : <span className="noimg" />}
      <span className="roster-name">
        {name}
        {sub && <small>{sub}</small>}
      </span>
      {rank && <span className={`rank mini rank-${rank}`}>{rank}</span>}
    </button>
  );
}
