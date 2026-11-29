import { useEffect, useState, type CSSProperties } from 'react';
import type { Character } from '../game/types';
import { useGarage } from '../game/garage';
import { ELEMENT_INFO } from '../game/data';
import { levelOf } from '../game/level';
import { CharacterCard } from './CharacterCard';
import { Showcase } from './StageView';
import { useItemBox } from '../game/itemBox';
import { BattlePrep, useLoadout } from './BattlePrep';
import type { Loadout } from '../game/loadout';
import { RosterTools, useRosterView } from './RobotRoster';

// ガレージの画面。pick のときは「コンピュータと対戦」の、戦うロボを選ぶ画面として使う（消すボタンは出さない）。
// 戦う前に「どうやって戦う？」（そのまま・アイテム・合体）を選ぶ（BattlePrep。2026-11-29）。
// story のときは、合体の数字を、それぞれのレベルの数字で見せる
export function Hangar({
  onFight,
  onBack,
  pick = false,
  barTitle,
  note,
  backLabel = '◀ タイトル',
  story = false,
}: {
  /** c：戦う姿（そのまま・アイテム・合体。story のときは、それぞれのレベルの数字）。loadout：選んだ選び方 */
  onFight: (c: Character, loadout: Loadout) => void;
  onBack: () => void;
  pick?: boolean;
  barTitle?: string; // 上の帯の文字（ストーリーで使う）
  note?: string; // 上の説明（ストーリーで使う）
  backLabel?: string;
  story?: boolean;
}) {
  const garage = useGarage();
  const box = useItemBox();
  if (import.meta.env.DEV) (window as any).__garage = garage; // 試すときに経験値を足すため（開発中だけ）
  const list = garage.list;
  const view = useRosterView(list);
  const [selSeed, setSelSeed] = useState<string | null>(null);
  const sel = view.shown.find((c) => c.seed === selSeed) ?? view.shown[0] ?? null;
  const setSel = (c: Character) => setSelSeed(c.seed);
  const prep = useLoadout(sel, list, box.arm, story);
  const fighter = prep.fighter;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    if (selSeed && !list.some((c) => c.seed === selSeed)) setSelSeed(null);
  }, [list, selSeed]);

  const remove = async (c: Character) => {
    if (!window.confirm(`${c.spec.name} をガレージから消しますか？（もとにもどせません）`)) return;
    setBusy(true);
    setErr('');
    try {
      await garage.remove(c);
      setSelSeed(null);
    } catch {
      setErr('消せませんでした。電波のよいところで、もう一度ためしてください。');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="screen hangar-screen">
      <header className="bar">
        <button className="btn ghost small" onClick={onBack}>
          {backLabel}
        </button>
        <span className="bar-title">{barTitle ?? (pick ? 'VS COMPUTER' : 'GARAGE')}</span>
        <span className="bar-right garage-count">
          {list.length} / {garage.limit}体
        </span>
      </header>
      {pick ? (
        <div className="garage-note">
          {note ?? 'コンピュータと戦うロボを 選んでください。ほかの人が作ったロボ（だれかのロボ）が、あいてになることも あります。'}
        </div>
      ) : (
        <div className="garage-note">
          {garage.cloud
            ? 'ログインしているので、ロボはクラウドに しまってあります。ほかのスマホでも、同じガレージです。'
            : 'ロボは、このスマホの中に しまってあります。Google でログインすると、クラウドに うつせます。'}
          {garage.left > 0 &&
            ` ガレージが いっぱいで、このスマホの ロボ ${garage.left}体を まだ うつせていません。どれかを消すと、うつります。`}
        </div>
      )}
      {err && <div className="error">{err}</div>}
      {!garage.ready ? (
        <div className="empty">ガレージを 読みこんでいます…</div>
      ) : list.length === 0 ? (
        <div className="empty">まだロボがいません。</div>
      ) : (
        <div className="split">
          <div className="split-stage">
            {sel && fighter && (
              <Showcase
                spec={fighter.spec}
                item={prep.loadout.mode === 'item' && sel.itemSeed ? box.find(sel.itemSeed)?.spec : undefined}
                className="stage"
              />
            )}
            <div className="roster-dock">
              <RosterTools view={view} total={list.length} />
              {/* key：並べかえ・しぼりこみを変えたら、列を左はしにもどす */}
              <div className="roster" key={`${view.sort}-${view.filter}`}>
                {view.shown.map((c) => (
                  <button
                    key={c.seed}
                    className={`roster-item${sel?.seed === c.seed ? ' on' : ''}`}
                    style={{ '--el': ELEMENT_INFO[c.spec.element].color } as CSSProperties}
                    onClick={() => setSel(c)}
                  >
                    {c.thumb ? <img src={c.thumb} alt="" /> : <span className="noimg" />}
                    <span className="roster-name">
                      {c.spec.name}
                      <small>Lv{levelOf(c)}</small>
                    </span>
                    <span className={`rank mini rank-${c.rank}`}>{c.rank}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
          {sel && (
            <div className="split-info">
              <CharacterCard c={sel} story={story} />
              <BattlePrep sel={sel} garage={garage} box={box} prep={prep} story={story} />
              <div className="actions">
                <button className="btn primary big" disabled={!fighter} onClick={() => fighter && onFight(fighter, prep.loadout)}>
                  {pick ? `${fighter?.spec.name ?? sel.spec.name} で戦う！` : 'バトルへ！'}
                </button>
                {!pick && (
                  <button className="btn ghost danger" disabled={busy} onClick={() => remove(sel)}>
                    ガレージから消す
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
