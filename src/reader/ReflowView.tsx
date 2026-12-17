import { useCallback, useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { AArrowDown, AArrowUp, ChevronsUp, ClipboardCopy, FileText, SlidersHorizontal, X } from "lucide-react";
import MoreMenu, { type MoreItem } from "./MoreMenu";
import Presence from "../ui/Presence";
import { onRovingKey } from "../ui/roving";
import { useT } from "../i18n";
import { ICON } from "../shell/icons";
import { linesOf, paragraphsOf, type Line, type Para } from "../convert/fromPdf";
import { pageLayout } from "../text/search";
import { pageLabel } from "./pageLabels";
import { loadReflowLayout, loadReflowSize, saveReflowLayout, saveReflowSize, type ReflowLayout } from "../prefs";

/** Pages read into text at a time, as the reader nears the end of what is shown. */
const BATCH = 4;
export const REFLOW_SIZES = [0.875, 1, 1.125, 1.25, 1.5, 1.75, 2];

/** The next text size up (+1) or down (-1) from `size`, within the steps above. */
export function stepSize(size: number, dir: 1 | -1): number {
  const i = REFLOW_SIZES.findIndex((s) => s >= size - 1e-6);
  const at = i < 0 ? REFLOW_SIZES.length - 1 : i;
  return REFLOW_SIZES[Math.min(REFLOW_SIZES.length - 1, Math.max(0, at + dir))];
}

/**
 * The median of every line size read so far, kept as counts per 0.01 pt (sizes past 300 pt count as
 * 300): adding a batch of pages costs its own lines, where sorting every size read so far again on
 * each batch grew with the length of the book.
 */
export class SizeMedian {
  private counts = new Uint32Array(30_001);
  private n = 0;
  add(sizes: number[]) {
    for (const s of sizes) {
      this.counts[Math.max(0, Math.min(30_000, Math.round(s * 100)))]++;
      this.n++;
    }
  }
  /** The size at the middle of the sorted sizes (12 when none yet). */
  get value(): number {
    if (!this.n) return 12;
    const want = Math.floor(this.n / 2);
    let seen = 0;
    for (let i = 0; i < this.counts.length; i++) {
      seen += this.counts[i];
      if (seen > want) return i / 100;
    }
    return 300;
  }
}

type Page = { page: number; paras: Para[] };

type Props = {
  doc: PDFDocumentProxy;
  /** 1-based page to start at. */
  start: number;
  /** The file's printed page names ("iv"), for the page headings. */
  labels?: string[] | null;
  /** The reader's page tone (" night", " sepia"…), so the text matches the pages. */
  toneClass: string;
  /** Back to the pages, at the page being read. */
  onClose(page: number): void;
  /** Copies the text shown so far. */
  onCopy?(text: string): void;
};

/** The text of the pages shown, page by page, paragraphs a blank line apart. */
export const reflowText = (pages: { paras: Para[] }[]): string =>
  pages
    .map((p) => p.paras.map((x) => x.text).join("\n\n"))
    .filter(Boolean)
    .join("\n\n");

/**
 * The document as plain text that flows to the screen's width, at a size the reader picks: easier
 * on a phone than a whole page. Pictures, tables and layout are left out (it says so).
 */
export default function ReflowView({ doc, start, labels, toneClass, onClose, onCopy }: Props) {
  const t = useT();
  const [size, setSize] = useState(loadReflowSize);
  const [layout, setLayout] = useState(loadReflowLayout);
  const [menu, setMenu] = useState(false);
  const closeMenu = useCallback(() => setMenu(false), []);
  const lay = (patch: Partial<ReflowLayout>) => {
    const next = { ...layout, ...patch };
    setLayout(next);
    saveReflowLayout(next);
  };
  const [pages, setPages] = useState<Page[]>([]);
  const [range, setRange] = useState({ first: start, last: start - 1 });
  const [busy, setBusy] = useState(false);
  const sizes = useRef(new SizeMedian());
  const scroller = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const reading = useRef(start);
  // The keyboard scrolls the text at once (arrows, Page Down, Space), not the pages under it.
  useEffect(() => scroller.current?.focus({ preventScroll: true }), []);

  const read = useCallback(
    async (from: number, to: number): Promise<Page[]> => {
      const lines: { page: number; lines: Line[] }[] = [];
      for (let p = from; p <= to; p++) lines.push({ page: p, lines: linesOf(await pageLayout(doc, p - 1).catch(() => ({ text: "", boxes: [] }))) });
      sizes.current.add(lines.flatMap((l) => l.lines.map((x) => x.size)));
      const body = sizes.current.value;
      return lines.map((l) => ({ page: l.page, paras: paragraphsOf(l.lines, body) }));
    },
    [doc],
  );

  const more = useCallback(async () => {
    if (busy || range.last >= doc.numPages) return;
    setBusy(true);
    const to = Math.min(doc.numPages, range.last + BATCH);
    const got = await read(range.last + 1, to);
    setPages((ps) => [...ps, ...got]);
    setRange((r) => ({ ...r, last: to }));
    setBusy(false);
  }, [busy, range.last, doc.numPages, read]);

  const earlier = async () => {
    if (busy || range.first <= 1) return;
    setBusy(true);
    const from = Math.max(1, range.first - BATCH);
    const el = scroller.current;
    const keep = el ? el.scrollHeight - el.scrollTop : 0;
    const got = await read(from, range.first - 1);
    setPages((ps) => [...got, ...ps]);
    setRange((r) => ({ ...r, first: from }));
    setBusy(false);
    // Stay on the same words: the new pages go in above them.
    requestAnimationFrame(() => {
      if (el) el.scrollTop = el.scrollHeight - keep;
    });
  };

  // More pages as the end comes near.
  useEffect(() => {
    const el = end.current;
    if (!el) return;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && void more(), { root: scroller.current, rootMargin: "600px" });
    io.observe(el);
    return () => io.disconnect();
  }, [more]);

  // Which page is being read: the last page heading that has passed the top. Measured once a frame
  // at most: each scroll event read the position of every page heading above the view.
  const scrollFrame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(scrollFrame.current), []);
  const onScroll = () => {
    if (scrollFrame.current) return;
    scrollFrame.current = requestAnimationFrame(() => {
      scrollFrame.current = 0;
      readingPage();
    });
  };
  const readingPage = () => {
    const el = scroller.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + 8;
    let page = reading.current;
    for (const h of el.querySelectorAll<HTMLElement>("[data-reflow-page]")) {
      if (h.getBoundingClientRect().top <= top) page = Number(h.dataset.reflowPage);
      else break;
    }
    reading.current = page;
  };
  /** The page being read right now (a scroll not yet measured this frame counts). */
  const pageNow = () => {
    readingPage();
    return reading.current;
  };

  const resize = (dir: 1 | -1 | 0) => {
    const next = dir ? stepSize(size, dir) : 1;
    setSize(next);
    saveReflowSize(next);
  };
  // Its own keys, ahead of the reader's under it: Ctrl +/−/0 size the text, Escape goes back to the page.
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyRef.current = (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && (e.key === "=" || e.key === "+" || e.key === "-" || e.key === "0")) resize(e.key === "-" ? -1 : e.key === "0" ? 0 : 1);
    else if (e.key === "Escape" && !menu && !(e.target as HTMLElement | null)?.closest?.("[role=dialog], [role=menu]")) onClose(pageNow());
    else return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener("keydown", on, true);
    return () => window.removeEventListener("keydown", on, true);
  }, []);
  const menuItems: MoreItem[] = [
    ...(["tight", "normal", "loose"] as const).map((s) => ({ group: 1, label: t.reflowSpacing[s], checked: layout.spacing === s, run: () => lay({ spacing: s }) })),
    ...(["narrow", "wide"] as const).map((w) => ({ group: 2, label: t.reflowWidth[w], checked: layout.width === w, run: () => lay({ width: w }) })),
    ...(onCopy ? [{ group: 3, label: t.reflowCopy, icon: ClipboardCopy, run: () => onCopy(reflowText(pages)) }] : []),
  ];

  return (
    <div className={`reflow${toneClass}`} role="region" aria-label={t.reflowOpen}>
      <div className="reflow-bar" role="toolbar" aria-label={t.reflowOpen} onKeyDown={onRovingKey}>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onClose(pageNow())}>
          <X size={ICON.sm} aria-hidden />
          {t.reflowClose}
        </button>
        <span className="reflow-spacer" />
        <button type="button" className="icon-btn" onClick={() => resize(-1)} disabled={size <= REFLOW_SIZES[0]} aria-label={t.reflowSmaller} title={t.reflowSmaller}>
          <AArrowDown size={ICON.md} />
        </button>
        <button type="button" className="icon-btn" onClick={() => resize(1)} disabled={size >= REFLOW_SIZES.at(-1)!} aria-label={t.reflowLarger} title={t.reflowLarger}>
          <AArrowUp size={ICON.md} />
        </button>
        <div className="tone-wrap">
          <button type="button" className="icon-btn" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((o) => !o)} aria-label={t.reflowLayout} title={t.reflowLayout}>
            <SlidersHorizontal size={ICON.md} />
          </button>
          <Presence show={menu}>
            <MoreMenu label={t.reflowLayout} items={menuItems} onClose={closeMenu} />
          </Presence>
        </div>
      </div>
      <div
        ref={scroller}
        tabIndex={-1}
        className={`reflow-scroll reflow-${layout.spacing} reflow-${layout.width}`}
        onScroll={onScroll}
        style={{ fontSize: `calc(var(--fs-lg) * ${size})` }}
      >
        <article className="reflow-text">
          <p className="reflow-note">{t.reflowNote}</p>
          {range.first > 1 && (
            <button type="button" className="btn btn-ghost btn-sm reflow-earlier" onClick={earlier} disabled={busy}>
              <ChevronsUp size={ICON.sm} aria-hidden />
              {t.reflowEarlier}
            </button>
          )}
          {pages.map(({ page, paras }) => (
            <section key={page} className="reflow-page">
              <button type="button" className="reflow-page-no" data-reflow-page={page} onClick={() => onClose(page)} title={t.reflowShowPage}>
                <FileText size={ICON.sm} aria-hidden />
                {t.edPage(pageLabel(labels, page) ?? page)}
              </button>
              {paras.length ? (
                paras.map((p, i) =>
                  p.heading ? (
                    <h3 key={i} dir={p.rtl ? "rtl" : "ltr"}>
                      {p.text}
                    </h3>
                  ) : (
                    <p key={i} dir={p.rtl ? "rtl" : "ltr"}>
                      {p.text}
                    </p>
                  ),
                )
              ) : (
                <p className="reflow-empty">{t.reflowNoText}</p>
              )}
            </section>
          ))}
          <div ref={end} className="reflow-end" aria-hidden />
        </article>
      </div>
    </div>
  );
}
