import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { Check, Copy, Highlighter, Search, Strikethrough, Underline, Volume2 } from "lucide-react";
import { useT } from "../i18n";
import { ICON } from "../shell/icons";
import { COLORS, newId, type Mark, type Rect, type Rgb } from "../editor/marks";
import { readingOrderSelection } from "./PageView";
import { lineRects, toUserRect } from "./selection";
import { copyText } from "../ui/clipboard";

type MarkKind = "highlight" | "underline" | "strike";

type Props = {
  /** The element holding the pages: only selections inside one of its pages get the menu. */
  host: RefObject<HTMLElement | null>;
  doc: PDFDocumentProxy;
  /** Degrees the reader turns pages on screen. */
  turn: number;
  /** A text mark made from the selection (page is 0-based, as in the editor). */
  onMark?(mark: Mark): void;
  onSearch?(text: string): void;
  /** Reads the selected text aloud (page is 1-based). */
  onSpeak?(page: number, text: string): void;
};

/** `text` on one line (search, speech); `raw` keeps the line breaks, for copying. */
type Sel = { page: number; text: string; raw: string; box: DOMRect };

const coarse = () => !!window.matchMedia?.("(pointer: coarse)").matches;
/** The selection is read this long after it last changed (dragging a selection handle). */
const SETTLE_MS = 250;
const MARK_COLORS: Record<MarkKind, Rgb> = {
  highlight: COLORS.yellow,
  underline: COLORS.blue,
  strike: COLORS.red,
};

/** The text inside the page's text layer that a range covers, as on-screen rects (no layer-sized boxes). */
function textRects(range: Range, pageEl: Element): DOMRect[] {
  const layer = pageEl.querySelector(".textLayer");
  if (!layer) return [];
  const out: DOMRect[] = [];
  const walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    if (!range.intersectsNode(node) || node.parentElement?.closest(".endOfContent")) continue;
    const part = document.createRange();
    part.selectNodeContents(node);
    if (node === range.startContainer) part.setStart(node, range.startOffset);
    if (node === range.endContainer) part.setEnd(node, range.endOffset);
    out.push(...Array.from(part.getClientRects()));
  }
  return out;
}

/** A small bar over selected text in the reader: mark it (in the editor), copy it, search for it, read it. */
export default function SelectionMenu({ host, doc, turn, onMark, onSearch, onSpeak }: Props) {
  const t = useT();
  const [sel, setSel] = useState<Sel | null>(null);
  const [copied, setCopied] = useState(false);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let down = false;
    const read = () => {
      const s = document.getSelection();
      if (!s || s.isCollapsed || !s.rangeCount) return setSel(null);
      const range = s.getRangeAt(0);
      const node = range.commonAncestorContainer;
      const el = node instanceof Element ? node : node.parentElement;
      const pageEl = el?.closest<HTMLElement>(".page[data-page]");
      if (!pageEl || !host.current?.contains(pageEl)) return setSel(null);
      const raw = (readingOrderSelection(s) ?? s.toString()).trim();
      const text = raw.replace(/\s+/g, " ");
      if (!text) return setSel(null);
      const rects = textRects(range, pageEl);
      if (!rects.length) return setSel(null);
      const box = new DOMRect(
        Math.min(...rects.map((r) => r.left)),
        Math.min(...rects.map((r) => r.top)),
        Math.max(...rects.map((r) => r.right)) - Math.min(...rects.map((r) => r.left)),
        Math.max(...rects.map((r) => r.bottom)) - Math.min(...rects.map((r) => r.top)),
      );
      setSel({ page: Number(pageEl.dataset.page), text, raw, box });
      setCopied(false);
    };
    const later = (ms: number) => {
      clearTimeout(timer);
      timer = setTimeout(read, ms);
    };
    const onChange = () => (down ? undefined : later(SETTLE_MS));
    const onDown = (e: PointerEvent) => {
      if (menu.current?.contains(e.target as Node)) return;
      down = true;
      clearTimeout(timer);
      setSel(null);
    };
    const onUp = () => {
      if (!down) return;
      down = false;
      later(10);
    };
    // The pages scroll under the bar: follow the text (read again once scrolling stops).
    const onScroll = () => {
      setSel(null);
      if (!down) later(SETTLE_MS);
    };
    const scroller = host.current?.closest(".reader-scroll") ?? host.current;
    document.addEventListener("selectionchange", onChange);
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("pointerup", onUp, true);
    document.addEventListener("pointercancel", onUp, true);
    scroller?.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      clearTimeout(timer);
      document.removeEventListener("selectionchange", onChange);
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("pointerup", onUp, true);
      document.removeEventListener("pointercancel", onUp, true);
      scroller?.removeEventListener("scroll", onScroll);
    };
  }, [host]);

  // Above the text with a mouse; below it on touch screens, where the system's own menu sits above.
  useLayoutEffect(() => {
    const el = menu.current;
    if (!el || !sel) return;
    // Layout size, not the box on screen: the menu is still scaled down by its opening animation.
    const width = el.offsetWidth;
    const height = el.offsetHeight;
    const margin = 8;
    const x = Math.min(Math.max(sel.box.left + sel.box.width / 2 - width / 2, margin), window.innerWidth - width - margin);
    const above = sel.box.top - height - margin;
    const below = sel.box.bottom + margin;
    const y = !coarse() && above > margin ? above : below + height < window.innerHeight - margin ? below : Math.max(margin, above);
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
  }, [sel]);

  if (!sel) return null;

  const done = () => {
    document.getSelection()?.removeAllRanges();
    setSel(null);
  };

  const mark = async (kind: MarkKind) => {
    const s = document.getSelection();
    const pageEl = host.current?.querySelector(`.page[data-page="${sel.page}"]`);
    if (!s?.rangeCount || !pageEl || !onMark) return;
    const range = s.getRangeAt(0);
    const rects = textRects(range, pageEl);
    const page = await doc.getPage(sel.page);
    const rotation = (page.rotate + turn) % 360;
    const box = pageEl.getBoundingClientRect();
    const base = page.getViewport({ scale: 1, rotation });
    const vp = page.getViewport({ scale: box.width / base.width, rotation });
    const user: Rect[] = rects.map((r) => toUserRect({ left: r.left - box.left, top: r.top - box.top, width: r.width, height: r.height }, (x, y) => vp.convertToPdfPoint(x, y)));
    const lines = lineRects(user);
    if (!lines.length) return;
    done();
    onMark({ id: newId(), page: sel.page - 1, kind, rects: lines, text: sel.text, color: MARK_COLORS[kind] });
  };

  // The lines stay lines, as Ctrl+C gives them (copyText falls back where the clipboard API is missing).
  const copy = async () => {
    try {
      await copyText(sel.raw);
      setCopied(true);
      setTimeout(done, 700);
    } catch {
      done();
    }
  };

  const items: { key: string; label: string; icon: typeof Copy; run(): void; hint?: string }[] = [];
  if (onMark) {
    items.push({ key: "highlight", label: t.selHighlight, icon: Highlighter, run: () => mark("highlight"), hint: t.selEditHint });
    items.push({ key: "underline", label: t.selUnderline, icon: Underline, run: () => mark("underline"), hint: t.selEditHint });
    items.push({ key: "strike", label: t.selStrike, icon: Strikethrough, run: () => mark("strike"), hint: t.selEditHint });
  }
  items.push({ key: "copy", label: copied ? t.selCopied : t.selCopy, icon: copied ? Check : Copy, run: copy });
  if (onSearch) items.push({ key: "search", label: t.selSearch, icon: Search, run: () => (onSearch(sel.text), done()) });
  if (onSpeak) items.push({ key: "speak", label: t.selSpeak, icon: Volume2, run: () => (onSpeak(sel.page, sel.text), done()) });

  return (
    <div ref={menu} className="sel-menu" role="toolbar" aria-label={t.selMenu} onPointerDown={(e) => e.preventDefault()}>
      {items.map(({ key, label, icon: Icon, run, hint }) => (
        <button key={key} type="button" className={`sel-btn sel-${key}`} onClick={run} title={hint ? `${label}: ${hint}` : label}>
          <Icon size={ICON.sm} aria-hidden />
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
}
