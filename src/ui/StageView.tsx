import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { CharacterSpec } from '../game/types';
import type { ItemSpec } from '../game/items';
import { Stage, type StageMode } from '../three/stage';

export function StageView({
  mode,
  onReady,
  onFail,
  fallback,
  className,
}: {
  mode: StageMode;
  onReady: (s: Stage) => void;
  onFail?: () => void; // 3D を出せなかったとき（onReady は呼ばれない）
  fallback?: ReactNode; // 3D のかわりに出すもの
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const cb = useRef(onReady);
  cb.current = onReady;
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    // 3D（WebGL）を使えないスマホやブラウザでは、ここで失敗する。3D のほかの部分は、そのまま使えるようにする
    let s: Stage;
    try {
      s = new Stage(ref.current!, mode);
    } catch (e) {
      console.warn('[stage] 3D を出せません', e);
      ref.current?.replaceChildren(); // 作りかけの 3D の画面を外す
      setFailed(true);
      onFail?.();
      return;
    }
    if (import.meta.env.DEV) (window as any).__stage = s; // 試すときに中を触るため（開発中だけ）
    cb.current(s);
    return () => s.dispose();
  }, [mode]);
  return (
    <div ref={ref} className={className ?? 'stage'}>
      {failed && fallback}
    </div>
  );
}

// 一体だけを台座の上で回して見せる
// item＝持たせているアイテム（2026-11-26）
export function Showcase({
  spec,
  item,
  reveal,
  className,
}: {
  spec: CharacterSpec;
  item?: ItemSpec;
  reveal?: boolean;
  className?: string;
}) {
  const stage = useRef<Stage | null>(null);
  const shown = useRef<{ spec: CharacterSpec; item?: ItemSpec } | null>(null);
  const show = (s: Stage) => {
    if (shown.current?.spec === spec && shown.current.item === item) return;
    shown.current = { spec, item };
    s.setShowcase(spec, item);
    if (reveal) s.reveal();
  };
  useEffect(() => {
    if (stage.current) show(stage.current);
  });
  return (
    <StageView
      mode="showcase"
      className={className}
      // 後ろにうすく出すロボ（stage-bg）は、文字の後ろなので何も出さない
      fallback={className?.includes('stage-bg') ? null : <div className="no3d">ここでは 3D のロボを 出せません</div>}
      onReady={(s) => {
        stage.current = s;
        shown.current = null;
        show(s);
      }}
    />
  );
}
