import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useScreens } from './lib/screens';
import { isMuted, setMuted, sfx, unlockAudio } from './lib/sfx';
import type { Character } from './game/types';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { Title } from './ui/Title';
import { About } from './ui/About';
import { MyPage } from './ui/MyPage';
import { Ranking } from './ui/Ranking';
import { NavMenu, type NavTarget } from './ui/NavMenu';
import { Create } from './ui/Create';
import { Hangar } from './ui/Hangar';
import { Items } from './ui/Items';
import { prefetchRival } from './game/rival';
import { Battle } from './ui/Battle';
import { Room } from './ui/Room';
import { ChapterView, StoryBattle, StoryMap } from './ui/Story';
import { BOSS_SLOT, chapterLevel, enemyAt } from './game/story';
import { advantageText, ELEMENT_INFO } from './game/data';
import type { NetBattle, RoomSession } from './net/room';
import type { Loadout } from './game/loadout';

const NAV_SCREENS: NavTarget[] = ['title', 'pick', 'story', 'room', 'create', 'hangar', 'items', 'mypage', 'ranking', 'about'];

// ロボの見本の画面は開発中だけ。本番のファイルには入れない
const Showroom = import.meta.env.DEV ? lazy(() => import('./ui/Showroom').then((m) => ({ default: m.Showroom }))) : null;

type Screen =
  | { name: 'title' }
  | { name: 'about' } // ピクセル・バトラーって？（#about でも開く）
  | { name: 'mypage' } // マイページ（戦績・ロボ）
  | { name: 'ranking' } // ランキング（プレイヤーとロボ）
  | { name: 'create'; make?: 'item' } // make：はじめから「アイテム」を選んでおく（アイテムの置き場から来たとき）
  | { name: 'hangar' }
  | { name: 'items' } // アイテムの置き場（2026-11-25）
  | { name: 'pick' } // コンピュータと対戦：戦うロボを選ぶ
  | { name: 'battle'; char: Character; key: number }
  | { name: 'room' }
  | { name: 'netbattle'; char: Character; net: NetBattle; key: number }
  | { name: 'story' } // ストーリー：章の一覧
  | { name: 'chapter'; no: number } // 章の5体
  | { name: 'storypick'; no: number; slot: number } // 戦うロボを選ぶ
  | { name: 'storybattle'; no: number; slot: number; seed: string; loadout: Loadout; key: number }; // loadout：そのまま・アイテム・合体

export function App() {
  // あそびかたのページは、URL の #about でも開ける（友達やおうちの人に、そのページを教えられるように）
  // 画面の行き来は useScreens（スマホの「もどる」で、前の画面にもどれるように）
  const { screen, menu, go, setMenu } = useScreens<Screen>(
    () => (location.hash === '#about' ? { name: 'about' } : { name: 'title' }),
    (s) => (s.name === 'about' ? '#about' : ''),
    (from) => {
      if (from.name === 'netbattle') from.net.close();
      if (from.name === 'room') leaveRoom();
    },
  );
  const fight = (char: Character) => go({ name: 'battle', char, key: Date.now() });
  const title = () => go({ name: 'title' });
  const about = () => go({ name: 'about' });
  const [muted, setMutedState] = useState(isMuted());

  // ふたりで対戦の部屋（部屋の画面とバトルの画面をまたいで、入ったままにする）
  const [session, setSession] = useState<RoomSession | null>(null);
  const sessionRef = useRef<RoomSession | null>(null);
  sessionRef.current = session;
  const onNetBattle = useCallback((net: NetBattle) => go({ name: 'netbattle', char: net.me, net, key: Date.now() }), [go]);
  const leaveRoom = () => {
    session?.leave();
    session?.close();
    setSession(null);
  };
  useEffect(() => {
    // ページを閉じたら、部屋から出る（届かなくても、60秒でいないことになる）
    const bye = () => void sessionRef.current?.leave();
    window.addEventListener('pagehide', bye);
    return () => window.removeEventListener('pagehide', bye);
  }, []);

  // ボタンを押したら音を鳴らす（ブラウザは、最初に触ったときから音を出せる）
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      unlockAudio();
      const btn = (e.target as HTMLElement | null)?.closest('button');
      if (btn && !btn.disabled && !btn.classList.contains('mute-btn')) sfx((btn.dataset.sfx as never) ?? 'click');
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, []);

  const toggleMute = () => {
    setMuted(!muted);
    setMutedState(!muted);
    if (muted) sfx('click');
  };
  const muteBtn = (
    <button className="mute-btn" onClick={toggleMute} aria-label={muted ? '音を出す' : '音を消す'}>
      {muted ? '🔇' : '🔊'}
    </button>
  );

  // スマホのメニュー（src/ui/NavMenu.tsx）から、ほかの画面へ
  const startPick = () => {
    void prefetchRival(); // あいてになる、ほかの人のロボを先にもらっておく（コンピュータと対戦だけ）
    go({ name: 'pick' });
  };
  const navGo = (to: NavTarget) => {
    // ふたりで対戦の部屋からほかの画面へ行くときは、部屋から出る（「◀ タイトル」と同じ）
    if (screen.name === 'room') leaveRoom();
    if (to === 'title') title();
    else if (to === 'about') about();
    else if (to === 'pick') startPick();
    else go({ name: to } as Screen);
  };
  // 画面を出せなかったとき（ErrorBoundary）の「タイトルにもどる」。部屋にいたら、部屋からも出る
  const giveUp = () => {
    if (screen.name === 'netbattle') screen.net.close();
    leaveRoom();
    title();
  };
  // いまの画面が、メニューのどれにあたるか（ストーリーの中の画面は「ストーリーモード」）
  const navCurrent: NavTarget | null =
    screen.name === 'chapter' || screen.name === 'storypick' ? 'story' : NAV_SCREENS.includes(screen.name as NavTarget) ? (screen.name as NavTarget) : null;
  // バトルの最中は、メニューを出さない（まちがえて押して、とちゅうで終わらないように）
  const inBattle = screen.name === 'battle' || screen.name === 'netbattle' || screen.name === 'storybattle';
  if (Showroom && location.search.includes('showroom'))
    return (
      <>
        <Suspense fallback={null}>
          <Showroom />
        </Suspense>
        {muteBtn}
      </>
    );

  return (
    <>
      <ErrorBoundary resetKey={screen} onTitle={giveUp}>
        {renderScreen()}
      </ErrorBoundary>
      {!inBattle && <NavMenu current={navCurrent} onGo={navGo} open={menu} setOpen={setMenu} />}
      {muteBtn}
    </>
  );

  function renderScreen() {
    switch (screen.name) {
      case 'title':
        return (
          <Title
            onAbout={about}
            onMyPage={() => go({ name: 'mypage' })}
            onRanking={() => go({ name: 'ranking' })}
            onCreate={() => go({ name: 'create' })}
            onHangar={() => go({ name: 'hangar' })}
            onItems={() => go({ name: 'items' })}
            onPick={startPick}
            onRoom={() => go({ name: 'room' })}
            onStory={() => go({ name: 'story' })}
          />
        );
      case 'about':
        return <About onBack={title} />;
      case 'mypage':
        return <MyPage onBack={title} />;
      case 'ranking':
        return <Ranking onBack={title} onMyPage={() => go({ name: 'mypage' })} />;
      case 'create':
        return <Create onFight={fight} onBack={title} initialMake={screen.make} />;
      case 'hangar':
        return <Hangar onFight={fight} onBack={title} />;
      case 'items':
        return <Items onBack={title} onCreate={() => go({ name: 'create', make: 'item' })} />;
      case 'pick':
        return <Hangar pick onFight={fight} onBack={title} />;
      case 'battle':
        return (
          <Battle
            key={screen.key}
            player={screen.char}
            record="cpu"
            onExit={title}
            onRematch={() => fight(screen.char)}
          />
        );
      case 'room':
        return <Room session={session} setSession={setSession} onBattle={onNetBattle} onBack={() => { leaveRoom(); title(); }} />;
      case 'story':
        return <StoryMap onChapter={(no) => go({ name: 'chapter', no })} onBack={title} />;
      case 'chapter':
        return (
          <ChapterView
            no={screen.no}
            onFight={(slot) => go({ name: 'storypick', no: screen.no, slot })}
            onBack={() => go({ name: 'story' })}
          />
        );
      case 'storypick': {
        const { no, slot } = screen;
        const enemy = enemyAt(no, slot);
        const el = enemy?.spec.element;
        return (
          <Hangar
            pick
            barTitle={`${no}章 ・ ${slot === BOSS_SLOT ? 'BOSS' : `${slot + 1}体目`}`}
            note={
              `相手は「${enemy?.spec.name ?? ''}」（${el ? ELEMENT_INFO[el].label : ''}・Lv${chapterLevel(no)}）。` +
              (el ? advantageText(el) : '') +
              'ロボは、自分のレベルの強さで戦います。'
            }
            backLabel="◀ 章の画面"
            onBack={() => go({ name: 'chapter', no })}
            story
            onFight={(c, loadout) => go({ name: 'storybattle', no, slot, seed: c.seed, loadout, key: Date.now() })}
          />
        );
      }
      case 'storybattle':
        return (
          <StoryBattle
            key={screen.key}
            no={screen.no}
            slot={screen.slot}
            seed={screen.seed}
            loadout={screen.loadout}
            onNext={(slot, seed) => go({ name: 'storybattle', no: screen.no, slot, seed, loadout: screen.loadout, key: Date.now() })}
            onPick={(slot) => go({ name: 'storypick', no: screen.no, slot })}
            onChapter={(no) => go({ name: 'chapter', no })}
            onMap={() => go({ name: 'story' })}
          />
        );
      case 'netbattle': {
        const back = () => {
          screen.net.close();
          go({ name: 'room' });
        };
        return <Battle key={screen.key} player={screen.char} net={screen.net} record="room" onExit={back} onRematch={back} />;
      }
    }
  }
}
