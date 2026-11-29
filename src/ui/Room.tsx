// ふたりで対戦の部屋。自分のロボを選んで入り、あいてが入ってきたら「バトル開始！」。
// 部屋はいまは一つだけ。入れるのは二人まで。Google でログインした人ならだれでも入れる。
// 知らない人とも会うので、出すのはロボの名前だけ。写真は自分のものだけ、自分の画面に出す。
// 入る前に「どうやって戦う？」（そのまま・アイテム・合体）を選ぶ（BattlePrep。2026-11-29。docs/FUSION.md）

import { useEffect, useState, type CSSProperties } from 'react';
import type { Character } from '../game/types';
import { useGarage } from '../game/garage';
import { useItemBox } from '../game/itemBox';
import { ELEMENT_INFO } from '../game/data';
import { RosterTools, useRosterView } from './RobotRoster';
import { login, useUser } from '../lib/firebase';
import {
  fairChar, isLocalRoom, makeNetBattle, openRoomLink, RoomSession, withPartner, type NetBattle, type RoomPlayer, type RoomState,
} from '../net/room';
import { BattlePrep, useLoadout } from './BattlePrep';

type Status = 'loading' | 'login' | 'error' | 'ready';

function Slot({ p, label, me, thumb }: { p?: RoomPlayer; label: string; me?: boolean; thumb?: string }) {
  if (!p)
    return (
      <div className="room-slot empty">
        <div className="room-slot-label">{label}</div>
        <div className="room-wait">
          <span className="room-dots">●●●</span>
          <span>あいてが 入ってくるのを 待っています</span>
        </div>
      </div>
    );
  // 部屋のロボは、こちらの画面で作り直したもので見せる（合体していれば、合体した名前）
  const c = fairChar(p.char);
  const el = ELEMENT_INFO[c.spec.element];
  return (
    <div className={`room-slot${me ? ' me' : ''}`} style={{ '--el': el.color } as CSSProperties}>
      <div className="room-slot-label">{label}</div>
      <div className="room-slot-body">
        {thumb ? <img src={thumb} alt="" /> : <span className="noimg" style={{ background: el.color }} />}
        <div>
          <div className="room-robot">
            <b>{c.spec.name}</b> <span className={`rank mini rank-${c.rank}`}>{c.rank}</span>
          </div>
          <div className="room-el">
            {el.label}
            {c.fusion && <span className="room-fusion">合体 {'★'.repeat(c.fusion.stars)}</span>}
          </div>
        </div>
      </div>
    </div>
  );
}

export function Room({
  session,
  setSession,
  onBattle,
  onBack,
}: {
  session: RoomSession | null;
  setSession: (s: RoomSession | null) => void;
  onBattle: (net: NetBattle) => void;
  onBack: () => void;
}) {
  const user = useUser();
  const [status, setStatus] = useState<Status>(session ? 'ready' : 'loading');
  const [state, setState] = useState<RoomState>(session?.state ?? { players: [], battle: null });
  const garage = useGarage();
  const hangar = garage.list;
  const view = useRosterView(hangar);
  const box = useItemBox();
  const [pick, setPick] = useState<Character | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  // 部屋につなぐ（Google でログインしてから）
  useEffect(() => {
    if (session) return;
    if (user === undefined && !isLocalRoom()) return;
    let off = false;
    setStatus('loading');
    openRoomLink().then((r) => {
      if (off) return;
      if (typeof r === 'string') setStatus(r);
      else {
        setSession(new RoomSession(r));
        setStatus('ready');
      }
    });
    return () => {
      off = true;
    };
  }, [user, session, setSession]);

  // だれがいるかを見張り、新しいバトルが始まったら飛びこむ
  useEffect(() => {
    if (!session) return;
    return session.on((s) => {
      setState(s);
      const b = session.freshBattle();
      if (b) onBattle(makeNetBattle(session, b));
    });
  }, [session, onBattle]);

  const me = session ? state.players.find((p) => p.uid === session.me) : undefined;
  const others = session ? state.players.filter((p) => p.uid !== session.me) : [];
  const full = !me && others.length >= 2;
  const joined = !!me;
  // 選べるのは、いま並んでいる（しぼりこみで消えていない）ロボだけ
  const shown = (c?: Character | null) => (c && view.shown.some((x) => x.id === c.id) ? c : undefined);
  // 部屋の中のロボ（me.char）は作り直したものなので、ガレージのロボを選んでおく
  const mine = me ? view.shown.find((x) => x.id === me.char.id) : undefined;
  const chosen = shown(pick) ?? mine ?? view.shown[0] ?? null;
  const prep = useLoadout(chosen, hangar, box.arm, false);

  const enter = async () => {
    if (!session || !chosen) return;
    setBusy(true);
    setErr('');
    try {
      // 選んだ戦い方で入る（アイテムは持たせて、合体は相手もいっしょに送る。数字は、受け取った画面が作り直す）
      const l = prep.loadout;
      const base = l.mode === 'item' ? box.arm(chosen) : chosen;
      const r = await session.join(withPartner(base, l.mode === 'fusion' ? prep.partner : undefined));
      if (r === 'full') setErr('いま、ほかの二人が 部屋を使っています。');
      setChoosing(false);
    } catch {
      setErr('部屋に入れませんでした。電波のよいところで、もう一度ためしてください。');
    } finally {
      setBusy(false);
    }
  };
  const start = async () => {
    if (!session) return;
    setBusy(true);
    setErr('');
    try {
      if (!(await session.start())) setErr('あいてが まだ 部屋にいません。');
    } catch {
      setErr('バトルを始められませんでした。もう一度ためしてください。');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="screen room-screen">
      <header className="bar">
        <button className="btn ghost small" onClick={onBack}>
          ◀ タイトル
        </button>
        <span className="bar-title">ふたりで対戦</span>
      </header>
      <div className="room-body">
        {status === 'loading' && <div className="empty">部屋に つないでいます…</div>}
        {status === 'login' && (
          <div className="empty room-msg">
            <p>ふたりで対戦するには、Google でログインしてください。</p>
            <button className="btn primary" onClick={() => login().catch(() => setErr('ログインできませんでした。'))}>
              Google でログイン
            </button>
          </div>
        )}
        {status === 'error' && <div className="empty">部屋に つなげませんでした。少しあとで、もう一度ひらいてください。</div>}

        {status === 'ready' && (
          <>
            <div className="room-slots">
              {joined ? (
                <>
                  <Slot p={me} label="あなた" me thumb={session?.myChar?.thumb} />
                  <div className="room-vs">VS</div>
                  <Slot p={others[0]} label="あいて" />
                </>
              ) : (
                <>
                  <Slot p={others[0]} label="部屋にいる人" />
                  {others[1] && <Slot p={others[1]} label="部屋にいる人" />}
                </>
              )}
            </div>
            <div className="room-note">
              {full
                ? 'いま、ほかの二人が 対戦しています。終わるのを待ってね。'
                : joined
                  ? others.length
                    ? 'ふたりそろいました！ どちらかが「バトル開始！」をおすと始まります。'
                    : 'あいてが 入ってくると、ここに出てきます。'
                  : others.length
                    ? `${others[0].name} が 待っています。ロボを選んで 入ろう！`
                    : 'まだ だれも いません。ロボを選んで 入って待とう。'}
            </div>

            {(!joined || choosing) && !full && (
              <div className="room-pick">
                {hangar.length === 0 ? (
                  <div className="empty">先に「写真から作る」で、ロボを作ってください。</div>
                ) : (
                  <>
                    <RosterTools view={view} total={hangar.length} />
                    <div className="roster">
                      {view.shown.map((c) => (
                        <button
                          key={c.id}
                          className={`roster-item${chosen?.id === c.id ? ' on' : ''}`}
                          style={{ '--el': ELEMENT_INFO[c.spec.element].color } as CSSProperties}
                          onClick={() => setPick(c)}
                        >
                          {c.thumb ? <img src={c.thumb} alt="" /> : <span className="noimg" />}
                          <span className="roster-name">{c.spec.name}</span>
                          <span className={`rank mini rank-${c.rank}`}>{c.rank}</span>
                        </button>
                      ))}
                    </div>
                    {chosen && <BattlePrep sel={chosen} garage={garage} box={box} prep={prep} story={false} />}
                    <button className="btn primary big" disabled={busy || !chosen} onClick={enter}>
                      {joined ? `${prep.fighter?.spec.name} に かえる` : `${prep.fighter?.spec.name} で 部屋に入る`}
                    </button>
                  </>
                )}
              </div>
            )}

            {joined && !choosing && (
              <div className="actions">
                <button className="btn primary big" disabled={busy || others.length === 0} onClick={start}>
                  バトル開始！
                </button>
                <button className="btn ghost" disabled={busy} onClick={() => setChoosing(true)}>
                  ロボを かえる
                </button>
              </div>
            )}
            {err && <div className="room-err">{err}</div>}
          </>
        )}
      </div>
    </div>
  );
}
