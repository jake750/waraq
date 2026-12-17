import { Component, type ReactNode } from "react";
import { AlertTriangle, ClipboardCopy } from "lucide-react";
import type { Strings } from "../i18n";
import { copyText } from "../ui/clipboard";
import { ICON } from "./icons";

type Props = { t: Strings; resetKey: unknown; onHome(): void; children: ReactNode };
type State = { failed: boolean; key: unknown; error?: unknown; copied?: boolean };

/** What crashed, in a few lines for a bug report: the error and where it was thrown. */
export function crashDetails(error: unknown, where: string): string {
  const e = error as { name?: string; message?: string; stack?: string } | null;
  const head = e?.message ? `${e.name ?? "Error"}: ${e.message}` : String(error);
  const stack = (e?.stack ?? "").split("\n").slice(1, 4).map((l) => l.trim()).filter(Boolean);
  return [`Waraq crashed on ${where}`, head, ...stack].join("\n");
}

/**
 * Catches a crash inside one screen, so the rest of the app (sidebar, settings, the queue) keeps working.
 * Changing `resetKey` (the route) clears the error.
 */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false, key: this.props.resetKey };

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { failed: true, error, copied: false };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    return props.resetKey !== state.key ? { failed: false, key: props.resetKey } : null;
  }

  componentDidCatch(error: unknown) {
    console.error("[waraq] screen crashed", error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const { t, onHome, resetKey } = this.props;
    // On Home itself, going Home changes nothing: the screen is drawn again instead.
    const again = () => {
      this.setState({ failed: false });
      onHome();
    };
    return (
      <div className="crash" role="alert">
        <AlertTriangle size={ICON.xl} aria-hidden />
        <h2>{t.crashTitle}</h2>
        <p>{t.crashBody}</p>
        <div className="crash-actions">
          <button className="btn btn-ghost" onClick={() => location.reload()}>
            {t.crashReload}
          </button>
          <button
            className="btn btn-ghost"
            onClick={() =>
              copyText(crashDetails(this.state.error, String(resetKey))).then(
                () => this.setState({ copied: true }),
                () => {},
              )
            }
          >
            <ClipboardCopy size={ICON.sm} aria-hidden />
            {this.state.copied ? t.copied : t.crashCopy}
          </button>
          <button className="btn btn-primary" autoFocus onClick={again}>
            {resetKey === "home" ? t.crashRetry : t.crashHome}
          </button>
        </div>
      </div>
    );
  }
}
