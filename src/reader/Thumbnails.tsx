import type { NightOptions } from "./night";
import { memo, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { PDFDocumentProxy } from "pdfjs-dist";
import PdfThumb from "../pdf/PdfThumb";
import { toneClassOf, visiblePagesDrawn } from "./PageView";
import { useT } from "../i18n";
import { pageLabel } from "./pageLabels";
import MoreMenu from "./MoreMenu";
import Presence from "../ui/Presence";
import { Bookmark, BookmarkMinus, ClipboardCopy, ZoomIn, ZoomOut } from "lucide-react";
import { ICON } from "../shell/icons";
import { loadThumbSize, saveThumbSize } from "../prefs";

/** Larger thumbnails (and a wider panel, in reader.css) on big screens; follows the window as it is resized. */
const thumbWidth = () => (typeof window !== "undefined" && window.innerWidth >= 1400 ? 168 : 132);
function useThumbWidth() {
  const [w, setW] = useState(thumbWidth);
  useEffect(() => {
    const on = () => setW(thumbWidth());
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return w;
}

type Props = {
  doc: PDFDocumentProxy;
  ratio: number;
  current: number;
  /** All pages in view with `current` (a two-page spread): each is marked as shown. */
  shown?: number[];
  night?: NightOptions | false;
  /** Quarter turns of the reader's view: the thumbnails turn with the pages. */
  turn?: number;
  /** Bookmarked pages (1-based) get a small ribbon; a bookmark's name shows as the thumbnail's tooltip. */
  marked?: ReadonlyMap<number, string>;
  labels?: string[] | null;
  onPick(page: number): void;
  /** A right click (or long press) on a thumbnail offers these for its page. */
  onBookmark?(page: number): void;
  onCopyText?(page: number): void;
};

/** Page thumbnails; each renders only while near the visible part of the list. Arrow keys move between them. */
export default function Thumbnails({ doc, ratio, current, shown, night = false, turn = 0, marked, labels, onPick, onBookmark, onCopyText }: Props) {
  const t = useT();
  const listRef = useRef<HTMLDivElement>(null);
  const [menuFor, setMenuFor] = useState<number | null>(null);
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  const onMenu = (e: React.MouseEvent) => {
    const page = Number((e.target as HTMLElement).closest<HTMLElement>("[data-thumb]")?.dataset.thumb);
    if (!page || (!onBookmark && !onCopyText)) return;
    e.preventDefault();
    // At the pointer on a computer; a sheet on phones (or from the menu key, which has no pointer).
    const phone = window.matchMedia?.("(max-width: 719px)").matches;
    setMenuAt(phone || (!e.clientX && !e.clientY) ? null : { x: e.clientX, y: e.clientY });
    setMenuFor(page);
  };
  // Small thumbnails fit more pages; large ones are easier to tell apart. The choice is kept.
  const [big, setBig] = useState(() => loadThumbSize() === "large");
  const width = Math.round(useThumbWidth() * (big ? 1.4 : 1));
  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-thumb="${current}"]`);
    if (!el) return;
    // Smooth only for a short way: gliding to a far page went past every thumbnail between, and
    // each one drew its page as it passed (then threw it away). A long jump lands at once.
    const far = Math.abs(el.getBoundingClientRect().top) > window.innerHeight * 2;
    el.scrollIntoView({ block: "nearest", behavior: far ? "auto" : "smooth" });
  }, [current]);
  const onKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const at = Number((document.activeElement as HTMLElement | null)?.dataset.thumb);
    if (!at) return;
    // B bookmarks the focused page (or takes its bookmark away), as Ctrl+D does for the page on screen.
    if (e.code === "KeyB" && !e.ctrlKey && !e.metaKey && !e.altKey && onBookmark) {
      e.preventDefault();
      onBookmark(at);
      return;
    }
    const to = e.key === "ArrowDown" || e.key === "ArrowRight" ? at + 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? at - 1 : e.key === "Home" ? 1 : e.key === "End" ? doc.numPages : 0;
    if (to < 1 || to > doc.numPages) return;
    e.preventDefault();
    const el = listRef.current?.querySelector<HTMLElement>(`[data-thumb="${to}"]`);
    el?.focus();
    el?.scrollIntoView({ block: "nearest" });
  };
  return (
    <>
    <div className="thumbs-bar">
      <button
        type="button"
        className="icon-btn"
        aria-pressed={big}
        onClick={() => {
          setBig(!big);
          saveThumbSize(big ? "small" : "large");
        }}
        aria-label={big ? t.thumbsSmaller : t.thumbsLarger}
        title={big ? t.thumbsSmaller : t.thumbsLarger}
      >
        {big ? <ZoomOut size={ICON.sm} /> : <ZoomIn size={ICON.sm} />}
      </button>
    </div>
    <div className="thumbs" ref={listRef} onKeyDown={onKey} onContextMenu={onMenu} aria-keyshortcuts={onBookmark ? "B" : undefined}>
      {Array.from({ length: doc.numPages }, (_, i) => (
        <Thumb
          key={i}
          doc={doc}
          page={i + 1}
          width={width}
          height={width * (turn % 180 ? 1 / ratio : ratio)}
          turn={turn}
          active={current === i + 1 || !!shown?.includes(i + 1)}
          marked={!!marked?.has(i + 1)}
          markName={marked?.get(i + 1) || undefined}
          label={pageLabel(labels, i + 1)}
          night={night}
          onPick={onPick}
        />
      ))}
      {/* Under <body>: the panel's own transforms would move a fixed menu. */}
      {createPortal(
      <Presence show={menuFor !== null}>
        {menuFor !== null && (
          <MoreMenu
            sheet={!menuAt}
            at={menuAt}
            title={`${t.page} ${pageLabel(labels, menuFor) ?? menuFor}`}
            onClose={() => setMenuFor(null)}
            items={[
              { label: t.goToPage, run: () => onPick(menuFor) },
              ...(onBookmark ? [{ label: marked?.has(menuFor) ? t.bookmarkRemove : t.bookmarkAdd, icon: marked?.has(menuFor) ? BookmarkMinus : Bookmark, run: () => onBookmark(menuFor) }] : []),
              ...(onCopyText ? [{ label: t.copyPageText, icon: ClipboardCopy, run: () => onCopyText(menuFor) }] : []),
            ]}
          />
        )}
      </Presence>,
      document.body,
      )}
    </div>
    </>
  );
}

// A file's first thumbnails wait until the page being read is drawn (they would otherwise queue ahead
// of it in pdf.js's worker); once that has happened, thumbnails scrolled to draw at once.
const waited = new WeakSet<PDFDocumentProxy>();
const waits = new WeakMap<PDFDocumentProxy, (cancelled: () => boolean) => Promise<void>>();
function firstWait(doc: PDFDocumentProxy) {
  let f = waits.get(doc);
  if (!f) {
    f = async (cancelled) => {
      if (waited.has(doc)) return;
      await visiblePagesDrawn(cancelled);
      if (!cancelled()) waited.add(doc);
    };
    waits.set(doc, f);
  }
  return f;
}

const Thumb = memo(function Thumb({
  doc,
  page,
  width,
  height,
  active,
  marked,
  label,
  markName,
  night,
  turn,
  onPick,
}: {
  doc: PDFDocumentProxy;
  page: number;
  width: number;
  height: number;
  active: boolean;
  marked: boolean;
  label: string | null;
  markName?: string;
  night: NightOptions | false;
  turn: number;
  onPick(page: number): void;
}) {
  const t = useT();
  return (
    <button
      className="thumb"
      data-thumb={page}
      aria-current={active ? "page" : undefined}
      aria-label={`${t.page} ${page}${label ? ` (${label})` : ""}${marked ? `, ${t.bookmarked}${markName ? `: ${markName}` : ""}` : ""}`}
      title={markName}
      onClick={() => onPick(page)}
    >
      <PdfThumb className={`thumb-canvas${toneClassOf(night)}`} doc={doc} index={page - 1} width={width} height={height} rotate={turn} night={night} margin={300} after={firstWait(doc)} />
      {marked && <i className="thumb-mark" aria-hidden />}
      <span dir="auto">{label ?? page}</span>
    </button>
  );
});
