// 画面を作るとちゅうで失敗したときの受け皿（2026-12-31）。これが無いと、画面が真っ白になって何もできなくなる。
//   ・App の中：いまの画面だけを、この案内に替える（部屋から出るなどの後始末は App ができる）
//   ・main.tsx：App ごと失敗したとき。ボタンでページを読みこみ直す

import { Component, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  /** これが変わったら（＝ほかの画面へ行ったら）、もう一度ふつうに出してみる */
  resetKey?: unknown;
  /** 「タイトルにもどる」。無ければ、ページを読みこみ直す */
  onTitle?: () => void;
}

export class ErrorBoundary extends Component<Props, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(e: unknown) {
    return { error: e instanceof Error ? e : new Error(String(e)) };
  }

  componentDidCatch(e: unknown) {
    console.error('[screen]', e);
  }

  componentDidUpdate(prev: Props) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const reload = () => location.replace(location.pathname + location.search);
    return (
      <div className="screen">
        <div className="notice" role="alert">
          <div className="notice-title">画面を 出せませんでした</div>
          <p>ごめんなさい。うまく 動かないところが ありました。しまってあるロボは、なくなっていません。</p>
          <div className="actions">
            <button className="btn primary" onClick={this.props.onTitle ?? reload}>
              タイトルに もどる
            </button>
            {this.props.onTitle && (
              <button className="btn ghost" onClick={reload}>
                ページを 読みこみ直す
              </button>
            )}
          </div>
          <small className="err-detail">（{error.message}）</small>
        </div>
      </div>
    );
  }
}
