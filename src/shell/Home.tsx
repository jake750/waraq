import { FilePen, FileStack, FileUp, Minimize2, FileOutput, ScanLine, Settings } from "lucide-react";
import type { ReactNode } from "react";
import { useT } from "../i18n";
import { isAndroid, isMac } from "../platform";
import { onRovingKey } from "../ui/roving";
import { OPEN_SETTINGS } from "./events";
import { ICON } from "./icons";

export type QuickAction = "convert" | "edit" | "merge" | "compress" | "scan";

type Props = {
  onOpen(): void;
  onQuick(a: QuickAction): void;
  /** The pointer or focus reached a quick action: its screen's code can start loading. */
  onIntent?(a: QuickAction): void;
  dragOver: boolean;
  /** A new version waits: the gear says so (phones). */
  hasUpdate?: boolean;
  recent: ReactNode;
};

export default function Home({ onOpen, onQuick, onIntent, dragOver, hasUpdate, recent }: Props) {
  const t = useT();
  const quick: [QuickAction, string, ReactNode][] = [
    ["convert", t.quickConvert, <FileOutput size={ICON.md} />],
    ["edit", t.quickEdit, <FilePen size={ICON.md} />],
    ["merge", t.quickMerge, <FileStack size={ICON.md} />],
    ["compress", t.quickCompress, <Minimize2 size={ICON.md} />],
    ["scan", t.quickScan, <ScanLine size={ICON.md} />],
  ];
  return (
    <div className="home page-scroll">
      <div className="page-inner">
        {/* Phones have no sidebar, so the app's name and mark sit at the top of Home. */}
        <header className="home-brand">
          <img src="/logo.svg" alt="" />
          <span>{t.appName}</span>
          <button type="button" className="icon-btn home-settings" onClick={() => window.dispatchEvent(new Event(OPEN_SETTINGS))} aria-label={hasUpdate ? `${t.settings} — ${t.updBadge}` : t.settings} title={t.settings}>
            <span className="badge-wrap">
              <Settings size={ICON.md} />
              {hasUpdate && <span className="badge-dot" aria-hidden />}
            </span>
          </button>
        </header>
        <section className={`dropzone fold${dragOver ? " over" : ""}`}>
          <div className="dropzone-icon">
            <FileUp size={ICON.xl} />
          </div>
          {/* Keyed, so the swap between the two titles fades instead of snapping. */}
          <h1 key={dragOver ? "drop" : "title"}>{dragOver ? t.dropHere : t.homeTitle}</h1>
          {/* Android has no drag and drop: don't invite it. */}
          <p>{isAndroid() ? t.homeSubPhone : t.homeSub}</p>
          <button
            className="btn btn-primary btn-lg"
            onClick={onOpen}
            aria-keyshortcuts={isAndroid() ? undefined : isMac() ? "Meta+O" : "Control+O"}
            title={isAndroid() ? undefined : `${isMac() ? "⌘" : "Ctrl+"}O`}
          >
            {t.openPdf}
          </button>
        </section>
        <nav className="quick" aria-label={t.quickTitle} onKeyDown={onRovingKey}>
          {quick.map(([a, label, icon]) => (
            <button key={a} className="quick-item" onClick={() => onQuick(a)} onPointerEnter={() => onIntent?.(a)} onPointerDown={() => onIntent?.(a)} onFocus={() => onIntent?.(a)}>
              <span className="quick-icon" data-kind={a}>{icon}</span>
              <span>{label}</span>
            </button>
          ))}
        </nav>
        <section>
          <h2 className="section-title">{t.recentTitle}</h2>
          {recent}
        </section>
      </div>
    </div>
  );
}
