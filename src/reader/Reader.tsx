import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import {
  BookOpen,
  BookMarked,
  ClipboardCopy,
  Keyboard,
  ChevronsLeftRightEllipsis,
  File,
  Maximize,
  Minimize,
  Moon,
  SunMoon,
  Coffee,
  Contrast,
  PenLine,
  PanelLeft,
  Proportions,
  Rows3,
  X,
  ZoomIn,
  ZoomOut, FileOutput, FolderOpen, Share2, Ellipsis, Sun, Flame, Printer, Bookmark, BookmarkMinus, Volume2, RotateCw, Camera, ChevronsDown, Minus, Plus, TextAlignStart, MessageSquareOff, ChevronDown, ArrowLeft, ArrowRight, type LucideIcon } from "lucide-react";
import MoreMenu, { type MoreItem } from "./MoreMenu";
import Snapshot from "./SnapLayer";
import PageJump from "./PageJump";
import { haptic } from "../ui/haptic";
import { isAndroid, isMac } from "../platform";
import { readerAction } from "./keys";
import { pageFromLabel, pageLabel } from "./pageLabels";
import { scrollProgress } from "./jumps";
import { useT } from "../i18n";
import { useBack } from "../shell/back";
import { useWakeLock } from "../ui/wakeLock";
import { detectRtl } from "../text/arabic";
import { pageText, type Match } from "../text/search";
import { loadAutoScrollSpeed, loadDocView, loadNightPrefs, saveAutoScrollSpeed, saveDocView, saveNightPrefs, type PageTone } from "../prefs";
import type { NightOptions } from "./night";
import ToneMenu from "./ToneMenu";
import SecretReveal from "./SecretReveal";
import { secretSession, secretTap, type TapStreak } from "./secretInk";
import ShortcutsDialog, { readerShortcuts } from "../shell/Shortcuts";
import { atScrollEdge, canPan, placeInPage, rowScales, pageOffsets, spreadGroups, visiblePages, withPageSize, parsePageNumber, rowAt, rowIndexAt, rowIndex, isDoubleTap, doubleTapScale, pinchSettles, DOUBLE_TAP_MS, type Tap } from "./layout";
import PageView, { drawnPages, readingOrderSelection, type HighlightRect } from "./PageView";
import { drawnThumbs } from "../pdf/PdfThumb";
import { setFullscreen } from "./fullscreen";
import "./reader.css";
import Presence, { EXIT_MS } from "../ui/Presence";
import { ICON } from "../shell/icons";
import FileName from "../ui/FileName";
import SelectionMenu from "./SelectionMenu";
import ReflowView from "./ReflowView";
import type { Mark } from "../editor/marks";
import { reducedMotion } from "../ui/motion";

export type ViewMode = "continuous" | "single" | "spread";
type Size = { w: number; h: number };

const GAP = 16;
// Space around the pages: phones keep only a thin margin so the page itself gets the width.
const PAD = typeof window !== "undefined" && window.innerWidth < 720 ? 10 : 24;
const MIN_SCALE = 0.25;
const MAX_SCALE = 5;
const ZOOM_STEP = 1.2;
/** How long the "Esc to leave" note stays after going full screen. */
const FULL_HINT_MS = 2500;
/** The steps the zoom menu offers, in percent. */
const ZOOM_STEPS = [50, 75, 100, 125, 150, 200, 300];

/**
 * `top`: a height on the page in PDF user space (a chapter or link target): it lands near the view's top.
 * A fraction of a page (12.4, from `at()`) lands that far down the page instead.
 */
export type ReaderApi = { goTo(page: number, top?: number): void };
/** The reader's own controls for the screen around it, kept current on every render. */
export type ReaderControls = { current: (ReaderApi & { page: number; /** The page with how far down it the view is (12.4). */ at(): number }) | null };

type Props = {
  doc: PDFDocumentProxy;
  docKey: string;
  name: string;
  initialPage?: number;
  onPageChange(page: number): void;
  onClose(): void;
  /** Side panel content (thumbnails, outline, search); receives the reader API. */
  /** `pages`: every page in view with `page` (both of a two-page spread). */
  panel?: (api: ReaderApi & { page: number; pages: number[]; rtl: boolean; night: NightOptions | false; turn: number }) => ReactNode;
  panelOpen?: boolean;
  onPanelToggle?(): void;
  /** Opens the search; `text`: what was selected on the page, to search for. */
  onFind?(text?: string): void;
  /** F3 / Shift+F3: the next or previous search result, with the panel open or not. */
  onFindStep?(dir: 1 | -1): void;
  /** Copies the text of `page` (1-based), in reading order. */
  onCopyPageText?(page: number): void;
  /** Copies text the reader already has (the reading view's). */
  onCopyText?(text: string): void;
  /** The file's printed page names ("iv"), when it has them (pageLabels.ts). */
  labels?: string[] | null;
  /** Alt+←/→: back or forward through the jumps; false when there is nowhere to go. */
  onHistory?(dir: -1 | 1): boolean;
  /** A link, the page box, the page slider or Home/End jumped away from `from` (the screen offers the way back). */
  onLinkJump?(from: number): void;
  /** Opens this document in the editor, at `page` (1-based) and with `marks` already added. */
  onEdit?(start?: { page: number; marks: Mark[] }): void;
  /** Searches the document for selected text. */
  onSearchText?(text: string): void;
  /** Reads selected text aloud. */
  onSpeakText?(page: number, text: string): void;
  /** Queues this document for conversion (to Word, images, text…). */
  onConvert?(): void;
  /** Shows the file in its folder (desktop files only). */
  onReveal?(): void;
  /** Hands the file to another app (Android). */
  onShare?(): void;
  /** Prints the document; `comments: false` prints it without its comments. */
  onPrint?(opts?: { comments?: boolean }): void;
  /** The file has comments and can be printed without them (desktop). */
  printClean?: boolean;
  /** Pages the user bookmarked, and marking or unmarking one. */
  bookmarks?: { has(page: number): boolean };
  onBookmark?(page: number): void;
  /** A part of a page as a PNG, and whether it is already on the clipboard. */
  onSnapshot?(png: Uint8Array, page: number, copied: boolean): void;
  /** Says why a snapshot came to nothing. */
  onSnapshotMiss?(): void;
  /** Shown over the reader's bar: the open files as tabs. */
  tabs?: ReactNode;
  /** Starts reading aloud from `page`. */
  onReadAloud?(page: number): void;
  /** Changes when a layer is shown or hidden. */
  layersKey?: number;
  /** Highlight rectangles per 1-based page. */
  highlights?: Map<number, HighlightRect[]>;
  /** Page to jump to when it changes (e.g. current search match). */
  focus?: Match | null;
  /** A bar under the header (the document's signatures). */
  notice?: ReactNode;
  /** Filled with `goTo` and the page, whether or not the side panel is open. */
  controls?: ReaderControls;
};

/** How long a double-tap zoom animates before the pages re-render at the new size. */
/** Auto scroll speeds, CSS pixels a second (index 1–4). */
const AUTO_SCROLL_PX = [0, 24, 45, 80, 140];
const DOUBLE_TAP_ANIM_MS = 240;
/** Scrolling this far in one direction hides or shows the phone's bottom bar. */
const BAR_TRAVEL = 24;

export default function Reader(p: Props) {
  const t = useT();
  const { doc } = p;
  const n = doc.numPages;
  const scroller = useRef<HTMLDivElement>(null);
  const pagesEl = useRef<HTMLDivElement>(null);

  const [box, setBox] = useState<Size>({ w: 800, h: 600 });
  // Drawn pages kept for this document go when it closes (after its pages have put theirs back).
  useEffect(() => () => void setTimeout(() => (drawnPages.clear(), drawnThumbs.clear())), [doc]);
  const [sizes, setSizes] = useState<Size[] | null>(null);
  const turnNow = useRef(0);
  // Auto scroll: 0 off, 1–4 slow to fast; any touch, wheel or key of the user's stops it.
  const [autoScroll, setAutoScroll] = useState(0);
  useWakeLock(autoScroll > 0);
  // The speed is kept for next time.
  useEffect(() => {
    if (autoScroll) saveAutoScrollSpeed(autoScroll);
  }, [autoScroll]);
  useEffect(() => {
    const el = scroller.current;
    if (!autoScroll || !el) return;
    let last = 0;
    let carry = 0;
    let id = requestAnimationFrame(function step(now) {
      if (last) {
        carry += (AUTO_SCROLL_PX[autoScroll] * (now - last)) / 1000;
        const whole = Math.floor(carry);
        carry -= whole;
        if (whole) el.scrollTop += whole;
        if (el.scrollTop + el.clientHeight >= el.scrollHeight - 1) return setAutoScroll(0);
      }
      last = now;
      id = requestAnimationFrame(step);
    });
    const stop = () => setAutoScroll(0);
    // A key of the reader's own (an arrow, Space, Escape) stops it too; bare modifiers don't.
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as Element | null)?.closest?.(".auto-scroll-bar")) return; // its own speed buttons
      // + and − change the speed as it runs, like the bar's buttons.
      if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key === "+" || e.key === "=" || e.key === "-")) {
        e.preventDefault();
        e.stopImmediatePropagation();
        return setAutoScroll((v) => Math.min(4, Math.max(1, v + (e.key === "-" ? -1 : 1))));
      }
      if (!["Shift", "Control", "Alt", "Meta"].includes(e.key)) stop();
    };
    el.addEventListener("pointerdown", stop);
    el.addEventListener("wheel", stop, { passive: true });
    window.addEventListener("keydown", onKey, true);
    return () => {
      cancelAnimationFrame(id);
      el.removeEventListener("pointerdown", stop);
      el.removeEventListener("wheel", stop);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [autoScroll]);
  // Rotate view: pages turned on screen only, in quarter turns (the file is unchanged).
  const [turn, setTurn] = useState(0);
  // Text view: the document as flowing text over the pages (closing goes back to the page read).
  const [reflow, setReflow] = useState(false);
  const rotateView = useCallback(() => {
    setTurn((v) => (turnNow.current = (v + 90) % 360));
    // Every page's width and height swap at once, so the layout doesn't wait for each page.
    setSizes((s) => s && s.map((z) => ({ ...z, w: z.h, h: z.w })));
  }, []);
  // Zoom, view mode and direction come back the way this document was last read.
  const saved = useMemo(() => loadDocView(p.docKey), [p.docKey]);
  const [fit, setFit] = useState<"width" | "page" | null>(() => (saved.zoom ? null : (saved.fit ?? "width")));
  const [manualScale, setManualScale] = useState(() => saved.zoom ?? 1);
  const [view, setView] = useState<ViewMode>(() => saved.view ?? "continuous");
  // Auto scroll belongs to the scrolling views: one page at a time has nothing to scroll through.
  useEffect(() => {
    if (view === "single") setAutoScroll(0);
  }, [view]);
  const [rtl, setRtl] = useState(() => saved.rtl ?? false);
  // Two pages: a book opens on its cover alone; slides and scans of open books pair 1–2 instead.
  const [cover, setCover] = useState(() => saved.cover ?? true);
  // The direction is saved only once it is known (detected from the text or chosen by hand),
  // so detection never overwrites the reader's own choice.
  const rtlKnown = useRef(saved.rtl !== undefined);
  useEffect(
    () => saveDocView(p.docKey, { view, ...(rtlKnown.current ? { rtl } : {}), ...(fit ? { fit } : { zoom: manualScale }), ...(cover ? {} : { cover }) }),
    [p.docKey, view, rtl, fit, manualScale, cover],
  );
  // Page tone: plain, night (recoloured), sepia or "auto" (night while the app is dark), chosen
  // from the moon button's menu and kept across documents and restarts with the night look.
  const [nightPrefs, setNightPrefs] = useState(loadNightPrefs);
  const { tone, level, warm, sepiaLevel } = nightPrefs;
  const setNight = useCallback(
    (change: Partial<typeof nightPrefs>) =>
      setNightPrefs((v) => {
        const next = { ...v, ...change };
        // A coloured tone chosen is the one N comes back to.
        if (next.tone === "night" || next.tone === "sepia" || next.tone === "contrast") next.lastTone = next.tone;
        return next;
      }),
    [],
  );
  useEffect(() => saveNightPrefs(nightPrefs), [nightPrefs]);
  const appDark = useAppDark();
  const shown: Exclude<PageTone, "auto"> = tone === "auto" ? (appDark ? "night" : "day") : tone;
  // The secret ink (secretInk.ts) sits over the chosen tone for this run of the app only.
  const [secret, setSecretNow] = useState(secretSession.on);
  const setSecret = useCallback((on: boolean) => {
    secretSession.on = on;
    setSecretNow(on);
  }, []);
  /** Any colour chosen on purpose puts the secret ink away. */
  const pickNight = useCallback(
    (change: Partial<typeof nightPrefs>) => {
      setSecret(false);
      setNight(change);
    },
    [setSecret, setNight],
  );
  // Night and sepia are both drawn into the canvas (night.ts); `night` carries whichever is shown.
  const night = useMemo<NightOptions | false>(
    () =>
      secret
        ? { level: 1, warm: false, sepia: true, secret: true }
        : shown === "night"
          ? { level, warm }
          : shown === "sepia"
            ? { level: sepiaLevel, warm: false, sepia: true }
            : shown === "contrast"
              ? { level: 1, warm: false, sepia: true, contrast: true }
              : false,
    [secret, shown, level, warm, sepiaLevel],
  );
  const toneClass = night ? (night.contrast ? " night contrast" : night.secret ? " sepia secret" : night.sepia ? " sepia" : " night") : "";
  const [toneMenu, setToneMenu] = useState(false);
  const [moreMenu, setMoreMenu] = useState(false);
  const [viewMenu, setViewMenu] = useState(false);
  const [zoomMenu, setZoomMenu] = useState(false);
  const closeZoomMenu = useCallback(() => setZoomMenu(false), []);
  const [snap, setSnap] = useState(false);
  const endSnap = useCallback(() => setSnap(false), []);
  const [jumpOpen, setJumpOpen] = useState(false);
  const toneLabel = secret ? t.secretInk : tone === "auto" ? t.toneAuto : tone === "night" ? t.night : tone === "sepia" ? t.sepia : tone === "contrast" ? t.toneContrast : t.toneDay;
  const [full, setFullNow] = useState(false);
  // Going full screen: the bars slide away first, then the layout changes (they come back by
  // themselves: motion.css animates a bar that reappears).
  const [leavingBars, setLeavingBars] = useState(false);
  const fullRef = useRef(full);
  fullRef.current = full;
  const setFull = useCallback((v: boolean | ((f: boolean) => boolean)) => {
    const f = fullRef.current;
    const next = typeof v === "function" ? v(f) : v;
    if (next && !f && !reducedMotion()) {
      setLeavingBars(true);
      setTimeout(() => {
        setLeavingBars(false);
        setFullNow(true);
      }, EXIT_MS);
      return;
    }
    setFullNow(next);
  }, []);
  const [keysHelp, setKeysHelp] = useState(false);
  const [scrollTop, setScrollTop] = useState(0);
  const [current, setCurrent] = useState(Math.min(Math.max(p.initialPage ?? 1, 1), n));
  const [pageInput, setPageInput] = useState(String(current));
  const pageBox = useRef<HTMLInputElement>(null);

  // Page sizes at scale 1: assume page 1's size everywhere, correct pages as they load.
  useEffect(() => {
    let alive = true;
    doc.getPage(1).then((pg) => {
      if (!alive) return;
      const v = pg.getViewport({ scale: 1, rotation: (pg.rotate + turnNow.current) % 360 });
      setSizes(Array.from({ length: n }, () => ({ w: v.width, h: v.height })));
    }).catch(() => {});
    // Reading direction from the first pages' text.
    (async () => {
      let sample = "";
      for (let i = 0; i < Math.min(3, n); i++) sample += await pageText(doc, i);
      if (alive && !rtlKnown.current) {
        rtlKnown.current = true;
        setRtl(detectRtl(sample));
      }
    })().catch(() => {});
    return () => {
      alive = false;
    };
  }, [doc, n]);

  useLayoutEffect(() => {
    const el = scroller.current!;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setBox({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  // Pages report their real size once loaded (a landscape table inside a portrait book).
  const onPageSize = useCallback((pg: number, w: number, h: number) => {
    setSizes((s) => (s ? withPageSize(s, pg - 1, { w, h }) : s));
  }, []);

  const rows = useMemo(() => {
    if (view === "spread") return spreadGroups(n, cover);
    return Array.from({ length: n }, (_, i) => [i + 1]);
  }, [view, n, cover]);

  // Each row fits on its own, so a wide page among narrow ones still fills the width.
  const scales = useMemo(
    () =>
      sizes
        ? rowScales(rows, sizes, fit, manualScale, { w: box.w - PAD * 2, h: box.h - PAD * 2 }, GAP, view === "spread" ? 2 : 1)
        : rows.map(() => 1),
    [rows, sizes, fit, manualScale, box, view],
  );

  const rowHeights = useMemo(
    () => (sizes ? rows.map((r, i) => Math.max(...r.map((pg) => sizes[pg - 1].h * scales[i]))) : []),
    [rows, sizes, scales],
  );
  const tops = useMemo(() => pageOffsets(rowHeights, GAP), [rowHeights]);
  const total = rowHeights.length ? tops[tops.length - 1] + rowHeights[rowHeights.length - 1] : 0;
  const rowsOfPages = useMemo(() => rowIndex(rows), [rows]);
  const rowOf = useCallback((page: number) => rowsOfPages.get(page) ?? -1, [rowsOfPages]);
  const scale = scales[Math.max(0, rowOf(current))] ?? 1;

  /** Counts jumps, so a late place on a page doesn't undo a newer jump. */
  const landing = useRef(0);
  const goTo = useCallback(
    (page: number, top?: number) => {
      const pg = Math.min(Math.max(1, Math.floor(page + 1e-9)), n);
      // 12.4: four tenths down page 12 (a place the jump history kept).
      const place = page > pg ? Math.min(page - pg, 0.999) : 0;
      setCurrent(pg);
      setPageInput(String(pg));
      const el = scroller.current;
      const going = ++landing.current;
      const rowTop = view === "single" ? 0 : (tops[rowOf(pg)] ?? 0) + PAD - 8;
      if (el) el.scrollTop = rowTop;
      if (el && place > 0.02 && top === undefined) {
        const h = rowHeights[rowOf(pg)] ?? 0;
        // One page at a time: the page shown is swapped on the next render, so wait for it.
        const land = () => landing.current === going && (el.scrollTop = rowTop + place * h + (view === "single" ? 0 : 8));
        if (view === "single") requestAnimationFrame(() => land());
        else land();
        return;
      }
      if (top === undefined || !el) return;
      // A chapter in the middle of a page: the place on it, once the page says where that is.
      const s = scales[rowOf(pg)] ?? 1;
      doc
        .getPage(pg)
        .then((page) => {
          if (landing.current !== going) return; // another jump came first
          const vp = page.getViewport({ scale: s, rotation: (page.rotate + turnNow.current) % 360 });
          const y = vp.convertToViewportPoint(0, top)[1];
          // Near the page's top the page's own top reads better; further down, a little room over the place.
          if (y > vp.height * 0.15 && y < vp.height) el.scrollTop = rowTop + y + (view === "single" ? PAD : 0) - 24;
        })
        .catch(() => {});
    },
    [n, tops, rowOf, view, scales, doc, rowHeights],
  );
  // A link inside a page goes to its target (and remembers where it came from). One function for
  // every page: a new one per render made every page on screen render again on each page turn.
  const followLink = useRef<(pg: number, top?: number) => void>(() => {});
  followLink.current = (pg, top) => {
    if (pg !== current) p.onLinkJump?.(current);
    goTo(pg, top);
  };
  const onPageLink = useCallback((pg: number, top?: number) => followLink.current(pg, top), []);

  // A page wider than the view starts where its lines start: the right edge in an Arabic book.
  const rtlNow = useRef(rtl);
  rtlNow.current = rtl;
  const alignStart = useCallback(() => {
    const el = scroller.current;
    if (!el || el.scrollWidth <= el.clientWidth + 1) return;
    const boxRtl = getComputedStyle(el).direction === "rtl";
    // In an rtl box scrollLeft 0 is the right edge and goes negative to the left.
    if (rtlNow.current) el.scrollLeft = boxRtl ? 0 : el.scrollWidth;
    else el.scrollLeft = boxRtl ? -el.scrollWidth : 0;
  }, []);

  // The direction is often found after the first pages are read: line the page up again then.
  useEffect(() => {
    if (placed.current) alignStart();
  }, [rtl, alignStart]);

  // Jump to the initial page once the layout exists.
  const placed = useRef(false);
  useEffect(() => {
    if (!placed.current && sizes) {
      placed.current = true;
      requestAnimationFrame(() => {
        goTo(current);
        alignStart();
        // Back on the lines where this document was left, not just the top of their page.
        const [page, place] = saved.at ?? [0, 0];
        const el = scroller.current;
        const r = rowOf(current);
        // (goTo leaves 8px over a scrolling page's top; the place is measured from the page itself.)
        if (el && page === current && place > 0.02) el.scrollTop += place * (rowHeights[r] ?? 0) + (view === "single" ? 0 : 8);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the layout first exists
  }, [sizes, goTo, current, alignStart]);

  // Keep the same page in view when the scale or view mode changes.
  const anchor = useRef(current);
  anchor.current = current;
  /** A finished pinch/wheel zoom: keep the point under the fingers or cursor where it was. */
  const focal = useRef<{ row: number; frac: number; page?: string; fx: number; vx: number; vy: number } | null>(null);
  const focused = useRef(false);
  useLayoutEffect(() => {
    const g = focal.current;
    const el = scroller.current;
    if (!g || !el) return;
    focal.current = null;
    focused.current = true;
    if (pagesEl.current) {
      pagesEl.current.style.transform = "";
      pagesEl.current.classList.remove("zooming");
    }
    const top = (view === "single" ? 0 : (tops[g.row] ?? 0)) + PAD + g.frac * (rowHeights[g.row] ?? 0);
    el.scrollTop = top - g.vy;
    const page = g.page ? el.querySelector<HTMLElement>(`.page[data-page="${g.page}"]`) : null;
    if (page) {
      const b = page.getBoundingClientRect();
      el.scrollLeft += b.left - el.getBoundingClientRect().left + g.fx * b.width - g.vx;
    }
  }, [scales, tops, rowHeights, view]);
  useEffect(() => {
    if (focused.current) {
      focused.current = false;
      return;
    }
    if (placed.current) {
      goTo(anchor.current);
      alignStart();
    }
    // The box matters only when fitting: at a manual zoom a scrollbar appearing must not jump the view.
    // A turned view swaps every page's width and height: the same page stays in view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fit, manualScale, fit && box.w, fit && box.h, view, turn, cover]);

  useEffect(() => {
    if (p.focus) goTo(p.focus.page + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.focus]);

  // Scrolling re-renders the reader only when the set of mounted rows changes, not every frame.
  const shownKey = useRef("");
  /** The page at the top of the view and how far down it the view is (placeInPage). */
  const lastPlace = useRef<[number, number] | null>(null);
  const progress = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLElement>(null);
  const onScroll = () => {
    const el = scroller.current!;
    // The bar casts a shadow once the pages slide under it.
    bar.current?.classList.toggle("scrolled", el.scrollTop > 4);
    // The reading-progress line: a CSS variable, so scrolling doesn't re-render.
    progress.current?.style.setProperty("--p", String(view === "single" ? current / n : scrollProgress(el.scrollTop, el.scrollHeight, el.clientHeight)));
    autoHideBar(el);
    const top = Math.max(0, el.scrollTop - PAD);
    // Also re-render when a row enters or leaves the view itself, so it can jump the render queue.
    const key = `${visiblePages(top, box.h, rowHeights, GAP, 2, tops).join()}|${visiblePages(top, box.h, rowHeights, GAP, 0, tops).join()}`;
    if (key !== shownKey.current) setScrollTop(el.scrollTop);
    if (view === "single") {
      const r = rowOf(current);
      lastPlace.current = [current, placeInPage(el.scrollTop, PAD, rowHeights[r] ?? 0)];
      return;
    }
    const r = rowIndexAt(el.scrollTop + el.clientHeight * 0.35 - PAD, tops);
    const pg = rows[r]?.[0] ?? 1;
    lastPlace.current = [pg, placeInPage(el.scrollTop, (tops[r] ?? 0) + PAD, rowHeights[r] ?? 0)];
    if (pg !== current) {
      setCurrent(pg);
      setPageInput(String(pg));
    }
  };

  // Read through a ref: a parent re-rendering (a conversion's progress) must not restart the debounce.
  const latest = useRef({ current, onPageChange: p.onPageChange });
  latest.current = { current, onPageChange: p.onPageChange };
  useEffect(() => {
    const id = setTimeout(() => latest.current.onPageChange(current), 500);
    return () => clearTimeout(id);
  }, [current]);
  // Leaving the reader inside the debounce window still saves the page, and the place on it
  // (kept as the pages scroll: a closed reader's scroller has already left the page).
  const docKey = p.docKey;
  useEffect(
    () => () => {
      const page = latest.current.current;
      latest.current.onPageChange(page);
      const at = lastPlace.current;
      if (at && at[0] === page) saveDocView(docKey, { ...loadDocView(docKey), at });
    },
    [docKey],
  );

  // Live zoom: while a gesture runs only a CSS transform changes (no React render, no page
  // re-layout, no canvas work); the real zoom is applied once, when the gesture ends.
  const clampScale = (s: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, s));
  const live = useRef<{ f: number; ox: number; oy: number; vx: number; vy: number; page?: string; fx: number } | null>(null);
  const liveFrame = useRef(0);
  /** Scales the pages by `f` more around a point on screen (client coordinates, read once per gesture). */
  const liveZoom = useCallback(
    (f: number, clientX: number, clientY: number) => {
      const el = scroller.current;
      const pages = pagesEl.current;
      if (!el || !pages) return;
      let g = live.current;
      if (!g) {
        // Everything measured once, before the first frame moves: a scale around this point keeps
        // the same spot of the same page under it, so the end of the gesture needs no measuring.
        const sr = el.getBoundingClientRect();
        const vx = clientX - sr.left;
        const vy = clientY - sr.top;
        const hit = pageUnder(pages, clientX, clientY);
        g = live.current = { f: 1, ox: el.scrollLeft + vx, oy: el.scrollTop + vy, vx, vy, page: hit?.page, fx: hit?.fx ?? 0.5 };
        pages.style.transformOrigin = `${g.ox}px ${g.oy}px`;
        pages.classList.add("zooming");
      }
      g.f = clampScale(scale * g.f * f) / scale;
      // A touchpad sends several events per frame: the transform is written once per frame.
      liveFrame.current ||= requestAnimationFrame(() => {
        liveFrame.current = 0;
        if (live.current) pages.style.transform = `scale(${live.current.f})`;
      });
    },
    [scale],
  );
  useEffect(() => () => cancelAnimationFrame(liveFrame.current), []);
  /** The scale that fits the current row to the view's width. */
  const widthScaleNow = useCallback(() => {
    if (!sizes) return scale;
    const r = Math.max(0, rowOf(current));
    return rowScales([rows[r]], sizes, "width", 1, { w: box.w - PAD * 2, h: box.h - PAD * 2 }, GAP, view === "spread" ? 2 : 1)[0];
  }, [sizes, scale, rowOf, current, rows, box, view]);
  /** The scale that shows the whole current row in the view. */
  const pageScaleNow = useCallback(() => {
    if (!sizes) return scale;
    const r = Math.max(0, rowOf(current));
    return rowScales([rows[r]], sizes, "page", 1, { w: box.w - PAD * 2, h: box.h - PAD * 2 }, GAP, view === "spread" ? 2 : 1)[0];
  }, [sizes, scale, rowOf, current, rows, box, view]);
  /** `settle`: a finished touch pinch, which springs back to the page width near it, or to the whole page below it. */
  const commitZoom = useCallback((settle = false) => {
    const g = live.current;
    live.current = null;
    cancelAnimationFrame(liveFrame.current);
    liveFrame.current = 0;
    if (!g) return;
    if (Math.abs(g.f - 1) < 0.01) {
      pagesEl.current?.style.removeProperty("transform");
      pagesEl.current?.classList.remove("zooming");
      return;
    }
    if (pagesEl.current) pagesEl.current.style.transform = `scale(${g.f})`;
    const y = g.oy - PAD;
    const at = view === "single" ? { row: rowOf(current), frac: y / (rowHeights[rowOf(current)] || 1) } : rowAt(y, tops, rowHeights);
    const next = settle ? pinchSettles(clampScale(scale * g.f), widthScaleNow(), pageScaleNow()) : clampScale(scale * g.f);
    // Back at the width (or the whole page) the page sits in the middle again: keep only the height under the fingers.
    focal.current = { ...at, page: typeof next === "string" ? undefined : g.page, fx: g.fx, vx: g.vx, vy: g.vy };
    if (next === "width" && fit === "width") {
      // Nothing to lay out again: the picture of the pages springs back to its own size.
      focal.current = null;
      const pages = pagesEl.current;
      if (pages) {
        pages.style.transition = `transform ${DOUBLE_TAP_ANIM_MS}ms var(--ease-out)`;
        pages.style.transform = "";
        setTimeout(() => {
          pages.style.transition = "";
          pages.classList.remove("zooming");
        }, DOUBLE_TAP_ANIM_MS);
      }
      return;
    }
    if (next === "width" || next === "page") return setFit(next);
    setManualScale(next);
    setFit(null);
  }, [scale, view, rowOf, current, rowHeights, tops, widthScaleNow, pageScaleNow, fit]);

  /** Buttons and keys: zoom around the middle of the view. */
  const zoomBy = useCallback(
    (f: number) => {
      const el = scroller.current;
      if (!el || !pagesEl.current) {
        setManualScale(clampScale(scale * f));
        setFit(null);
        return;
      }
      const r = el.getBoundingClientRect();
      liveZoom(f, r.left + el.clientWidth / 2, r.top + el.clientHeight / 2);
      commitZoom();
    },
    [scale, liveZoom, commitZoom],
  );

  // A jump of more than a page leaves a way back (the back chip, Alt+←), as the panel's jumps do.
  const onLinkJump = p.onLinkJump;
  const jumpTo = useCallback(
    (page: number) => {
      const pg = Math.min(Math.max(1, Math.round(page)), n);
      if (Math.abs(pg - current) > 1) onLinkJump?.(current);
      goTo(pg);
    },
    [n, current, goTo, onLinkJump],
  );

  const step = useCallback(
    (dir: 1 | -1) => {
      const r = rowOf(current) + dir;
      if (r >= 0 && r < rows.length) goTo(rows[r][0]);
    },
    [rowOf, current, rows, goTo],
  );

  /**
   * Single view, scrolled past a page's end: the next page opens at its top, and going back opens
   * the previous one at its bottom, so reading backwards carries on where it was.
   */
  const stepFromEdge = useCallback(
    (dir: 1 | -1) => {
      const first = rowOf(current) <= 0;
      step(dir);
      if (dir > 0 || first) return;
      requestAnimationFrame(() => {
        const el = scroller.current;
        if (el) el.scrollTop = el.scrollHeight;
      });
    },
    [step, rowOf, current],
  );

  // Full screen follows `full`; always leave it when the reader closes.
  useEffect(() => {
    void setFullscreen(full);
  }, [full]);
  // Where there is a keyboard, a moment's reminder of the way out.
  const [fullHint, setFullHint] = useState(false);
  useEffect(() => {
    if (!full || isAndroid() || !window.matchMedia?.("(hover: hover)").matches) return setFullHint(false);
    setFullHint(true);
    const id = setTimeout(() => setFullHint(false), FULL_HINT_MS);
    return () => clearTimeout(id);
  }, [full]);
  useEffect(() => () => void setFullscreen(false), []);
  useBack(full, () => setFull(false));
  // The browser's own exit (Esc in a browser, the Android back gesture) turns it off here too.
  useEffect(() => {
    const onChange = () => {
      if (!document.fullscreenElement && !("__TAURI_INTERNALS__" in window)) setFull(false);
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, [setFull]);

  // Keyboard (desktop). Arrow keys follow the reading direction.
  const { onFind, onFindStep, onClose, onPrint, onBookmark, onHistory } = p;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as Element | null;
      if (target instanceof Element && target.closest("input, textarea, select, [contenteditable]")) {
        // Escape in the panel's (empty) search or filter box: back to the pages, not nothing.
        if (e.key === "Escape" && !e.defaultPrevented && target.closest(".reader-panel") && !document.querySelector('[aria-modal="true"]')) {
          e.preventDefault();
          scroller.current?.focus({ preventScroll: true });
        }
        return;
      }
      // Space presses a focused button (a thumbnail, an entry of the contents), as everywhere else.
      if (e.key === " " && target instanceof Element && target.closest("button, a[href], summary, [role=button], [role=menuitem], [role=menuitemradio], [role=menuitemcheckbox], [role=tab], [role=checkbox], [role=switch], [role=option], [role=radio]")) return;
      // The text view covers the pages and scrolls itself (its own keys: Ctrl +/−, Escape).
      if (reflow) return;
      if (keysHelp) return; // the dialog handles its own keys
      // Settings, a password or another dialog on top owns the keyboard (one Escape closes only it).
      if (e.defaultPrevented || document.querySelector('[aria-modal="true"]')) return;
      const action = readerAction(
        { key: e.key, code: e.code, ctrl: e.ctrlKey, meta: e.metaKey, shift: e.shiftKey, alt: e.altKey },
        { rtl, single: view === "single" },
      );
      const el = scroller.current;
      // A page zoomed wider than the view: ←/→ move across it first, and turn the page at its edge.
      if ((action === "next" || action === "prev") && el && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        const dir = e.key === "ArrowRight" ? 1 : -1;
        if (canPan(el.scrollLeft, el.scrollWidth - el.clientWidth, getComputedStyle(el).direction === "rtl", dir)) {
          el.scrollBy({ left: dir * Math.max(40, el.clientWidth * 0.2), behavior: reducedMotion() ? "auto" : "smooth" });
          e.preventDefault();
          return;
        }
      }
      switch (action) {
        case "help": setKeysHelp(true); break;
        case "zoomIn": zoomBy(ZOOM_STEP); break;
        case "zoomOut": zoomBy(1 / ZOOM_STEP); break;
        case "fitWidth": setFit("width"); break;
        case "fitPage": setFit("page"); break;
        case "actualSize":
          setManualScale(1);
          setFit(null);
          break;
        case "find": {
          // Text selected on a page is what you want to find, as in a browser.
          const sel = document.getSelection();
          const inPages = !!sel?.rangeCount && !sel.isCollapsed && !!pagesEl.current?.contains(sel.getRangeAt(0).commonAncestorContainer);
          const text = inPages && sel ? (readingOrderSelection(sel) ?? sel.toString()).replace(/\s+/g, " ").trim() : "";
          onFind?.(text && text.length <= 200 ? text : undefined);
          break;
        }
        case "findNext": if (!onFindStep) return; onFindStep(1); break;
        case "findPrev": if (!onFindStep) return; onFindStep(-1); break;
        case "goToPage":
          if (pageBox.current?.offsetParent) {
            pageBox.current.focus();
            pageBox.current.select();
          } else setJumpOpen(true);
          break;
        case "print": if (!onPrint) return; onPrint(); break;
        case "bookmark": if (!onBookmark) return; onBookmark(current); break;
        case "selectPage": {
          const layer = pagesEl.current?.querySelector(`.page[data-page="${current}"] .textLayer`);
          const sel = document.getSelection();
          if (!layer || !sel) return;
          const range = document.createRange();
          range.selectNodeContents(layer);
          sel.removeAllRanges();
          sel.addRange(range);
          break;
        }
        case "next": step(1); break;
        case "prev": step(-1); break;
        case "first": jumpTo(1); break;
        case "last": jumpTo(n); break;
        case "screenDown":
        case "screenUp":
        case "lineDown":
        case "lineUp": {
          if (!el) return;
          const dir = action === "screenDown" || action === "lineDown" ? 1 : -1;
          const screen = action === "screenDown" || action === "screenUp";
          // One page at a time: a page taller than the view is read to its end before it turns.
          if (view === "single" && atScrollEdge(el.scrollTop, el.scrollHeight, el.clientHeight, dir)) {
            stepFromEdge(dir);
            break;
          }
          const by = screen ? el.clientHeight * 0.9 : Math.max(40, el.clientHeight * 0.1);
          el.scrollBy({ top: dir * by, behavior: reducedMotion() ? "auto" : "smooth" });
          break;
        }
        case "fullscreen": setFull((f) => !f); break;
        case "rotate": rotateView(); break;
        // N: plain pages ↔ the coloured tone last chosen (night, sepia or high contrast).
        case "night": pickNight({ tone: shown !== "day" && !secret ? "day" : nightPrefs.lastTone }); break;
        case "historyBack": if (!onHistory?.(-1)) return; break;
        case "historyForward": if (!onHistory?.(1)) return; break;
        case "escape": {
          // One Escape undoes the nearest thing: a selection on the page, then the panel's focus
          // (back to the pages), then full screen; only then does it close the file.
          const sel = document.getSelection();
          if (sel && !sel.isCollapsed && sel.anchorNode && pagesEl.current?.contains(sel.anchorNode)) sel.removeAllRanges();
          else if (document.activeElement?.closest(".reader-panel")) el?.focus({ preventScroll: true });
          else if (full) setFull(false);
          else onClose();
          break;
        }
        default: return;
      }
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [zoomBy, step, stepFromEdge, rotateView, nightPrefs.lastTone, rtl, goTo, jumpTo, n, view, onFind, onFindStep, onClose, onPrint, onBookmark, onHistory, current, full, keysHelp, shown, secret, pickNight, setFull, reflow]);

  // Copy Arabic selections in reading order.
  useEffect(() => {
    const onCopy = (e: ClipboardEvent) => {
      const sel = document.getSelection();
      const text = sel && readingOrderSelection(sel);
      if (text && e.clipboardData) {
        e.clipboardData.setData("text/plain", text);
        e.preventDefault();
      }
    };
    document.addEventListener("copy", onCopy);
    return () => document.removeEventListener("copy", onCopy);
  }, []);

  // Ctrl+wheel (and trackpad pinch) zoom on desktop.
  // The wheel zoom ends once the wheel/touchpad has been quiet this long.
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined);
  // One page at a time: the wheel turns the page once it has pushed past the page's end
  // (a little more than one notch, and not again straight away).
  const wheelPage = useRef({ single: false, step: (_: 1 | -1) => {}, push: 0, at: 0 });
  wheelPage.current.single = view === "single";
  wheelPage.current.step = stepFromEdge;
  useEffect(() => {
    const el = scroller.current!;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) {
        const w = wheelPage.current;
        if (!w.single || !e.deltaY) return;
        const atEdge = e.deltaY > 0 ? el.scrollTop + el.clientHeight >= el.scrollHeight - 2 : el.scrollTop <= 1;
        if (!atEdge) return void (w.push = 0);
        w.push += e.deltaY;
        if (Math.abs(w.push) < 120 || e.timeStamp - w.at < 450) return;
        w.step(w.push > 0 ? 1 : -1);
        w.push = 0;
        w.at = e.timeStamp;
        return;
      }
      e.preventDefault();
      // A touchpad pinch sends many small deltas, a mouse wheel few big ones.
      liveZoom(Math.min(1.25, Math.max(1 / 1.25, Math.exp(-e.deltaY * 0.01))), e.clientX, e.clientY);
      clearTimeout(settle.current);
      settle.current = setTimeout(commitZoom, 180);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [liveZoom, commitZoom]);
  useEffect(() => () => clearTimeout(settle.current), []);

  // Two-finger pinch on touch screens: live CSS scale around the fingers, real zoom on release.
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ last: number } | null>(null);
  const dist = () => {
    const [a, b] = [...pointers.current.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  // Phones: the bottom bar slides away while reading down and comes back on the way up, at either
  // end of the document, or on a tap on the page. (The class only moves the bar on phones, see CSS.)
  const lastY = useRef(0);
  const travel = useRef(0);
  const setBarHidden = (hidden: boolean) => bar.current?.classList.toggle("bar-hidden", hidden);
  const autoHideBar = (el: HTMLElement) => {
    const y = el.scrollTop;
    const dy = y - lastY.current;
    lastY.current = y;
    if (y < BAR_TRAVEL || y + el.clientHeight >= el.scrollHeight - BAR_TRAVEL) return setBarHidden(false);
    // Zooms and page jumps move the view too, but they aren't the reader scrolling.
    if (pinch.current || live.current || Math.abs(dy) > 400) return (travel.current = 0);
    travel.current = Math.sign(dy) === Math.sign(travel.current) ? travel.current + dy : dy;
    if (travel.current > BAR_TRAVEL) setBarHidden(true);
    else if (travel.current < -BAR_TRAVEL) setBarHidden(false);
  };
  const tap = useRef<{ x: number; y: number; t: number } | null>(null);
  // Touch: a single tap waits a moment for a second one (double tap zooms, single shows/hides the bar).
  const lastTap = useRef<Tap | null>(null);
  const singleTap = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(singleTap.current), []);
  const zooming = useRef(false);

  /** Double tap: zoom in around the tapped point, or back to the page width when zoomed in. */
  const doubleTapZoom = (clientX: number, clientY: number) => {
    const el = scroller.current;
    const pages = pagesEl.current;
    if (!el || !pages || !sizes || zooming.current) return;
    const widthScale = widthScaleNow();
    const target = doubleTapScale(scale, widthScale, MAX_SCALE);
    const back = target === widthScale;
    const finish = () => {
      pages.style.transition = "";
      zooming.current = false;
      commitZoom();
      if (back) setFit("width");
    };
    zooming.current = true;
    if (reducedMotion()) {
      liveZoom(target / scale, clientX, clientY);
      return finish();
    }
    // The pages grow (or shrink) under the finger as a picture first; the real zoom follows.
    pages.style.transition = `transform ${DOUBLE_TAP_ANIM_MS}ms var(--ease-emph)`;
    liveZoom(target / scale, clientX, clientY);
    setTimeout(finish, DOUBLE_TAP_ANIM_MS);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    tap.current = e.isPrimary ? { x: e.clientX, y: e.clientY, t: e.timeStamp } : null;
    if (e.pointerType !== "touch") return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) pinch.current = { last: dist() };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current && pointers.current.size === 2) {
      const d = dist();
      if (!d || !pinch.current.last) return;
      const [a, b] = [...pointers.current.values()];
      liveZoom(d / pinch.current.last, (a.x + b.x) / 2, (a.y + b.y) / 2);
      pinch.current.last = d;
    }
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const start = tap.current;
    tap.current = null;
    const still = start && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 10 && e.timeStamp - start.t < 350;
    if (e.type === "pointerup" && still && pointers.current.size <= 1 && !(e.target as Element).closest?.("a")) {
      const now = { x: e.clientX, y: e.clientY, t: e.timeStamp };
      const toggleBar = () => {
        if (window.getSelection()?.isCollapsed !== false) bar.current?.classList.toggle("bar-hidden");
      };
      clearTimeout(singleTap.current);
      if (e.pointerType !== "touch") toggleBar();
      else if (isDoubleTap(lastTap.current, now)) {
        lastTap.current = null;
        doubleTapZoom(e.clientX, e.clientY);
      } else {
        lastTap.current = now;
        singleTap.current = setTimeout(toggleBar, DOUBLE_TAP_MS);
      }
    }
    pointers.current.delete(e.pointerId);
    if (pinch.current && pointers.current.size < 2) {
      pinch.current = null;
      commitZoom(true);
    }
  };

  // Single page: the pages before and after are drawn too, hidden, so turning a page is instant.
  const shownRows =
    view === "single"
      ? [rowOf(current) - 1, rowOf(current), rowOf(current) + 1].filter((r) => r >= 0 && r < rows.length)
      : sizes
        ? visiblePages(Math.max(0, scrollTop - PAD), box.h, rowHeights, GAP, 2, tops)
        : [];
  // Rows actually on screen; the rest of shownRows are drawn a moment later, after these.
  const onScreen = new Set(
    view === "single" ? [rowOf(current)] : sizes ? visiblePages(Math.max(0, scrollTop - PAD), box.h, rowHeights, GAP, 0, tops) : [],
  );
  shownKey.current = `${shownRows.join()}|${[...onScreen].join()}`;

  // A number goes to that page; a word goes to the page printed with it ("iv"), when the file names its pages.
  const submitPage = () => {
    const v = parsePageNumber(pageInput);
    const byLabel = Number.isFinite(v) ? null : pageFromLabel(p.labels, pageInput);
    if (Number.isFinite(v)) jumpTo(v);
    else if (byLabel) jumpTo(byLabel);
    else setPageInput(String(current));
  };
  const label = pageLabel(p.labels, current);

  const views: [ViewMode, LucideIcon, string][] = [
    ["continuous", Rows3, t.viewContinuous],
    ["single", File, t.viewSingle],
    ["spread", BookOpen, t.viewSpread],
  ];
  // The View menu: how pages show, how they fit, which way they turn, as ticked choices (one
  // labelled button in place of seven toggles that looked like commands).
  const viewItems: MoreItem[] = [
    ...views.map(([v, icon, label]) => ({ group: 1, label, icon, checked: view === v, run: () => setView(v) })),
    ...(view === "spread" ? [{ group: 1.5, label: t.viewCover, icon: BookMarked, checked: cover, toggle: true, run: () => setCover((c) => !c) }] : []),
    { group: 2, label: t.fitWidth, icon: ChevronsLeftRightEllipsis, checked: fit === "width", run: () => setFit("width"), keys: `${isMac() ? "⌘" : "Ctrl+"}0` },
    { group: 2, label: t.fitPage, icon: Proportions, checked: fit === "page", run: () => setFit("page") },
    ...([true, false] as const).map((r) => ({
      group: 3,
      label: r ? t.dirRtl : t.dirLtr,
      icon: r ? ArrowLeft : ArrowRight,
      checked: rtl === r,
      run: () => {
        rtlKnown.current = true;
        setRtl(r);
      },
    })),
  ];
  const ViewIcon = views.find(([v]) => v === view)?.[1] ?? Rows3;
  const zmod = isMac() ? "⌘" : "Ctrl+";
  const zoomItems: MoreItem[] = [
    ...ZOOM_STEPS.map((z) => ({
      group: 1,
      label: `${z}%`,
      checked: !fit && Math.round(manualScale * 100) === z,
      run: () => {
        setManualScale(z / 100);
        setFit(null);
      },
      keys: z === 100 ? `${zmod}1` : undefined,
    })),
    { group: 2, label: t.fitWidth, icon: ChevronsLeftRightEllipsis, checked: fit === "width", run: () => setFit("width"), keys: `${zmod}0` },
    { group: 2, label: t.fitPage, icon: Proportions, checked: fit === "page", run: () => setFit("page"), keys: `${zmod}2` },
  ];

  const api = { goTo, page: current, pages: rows[rowOf(current)] ?? [current], rtl, night, turn };
  // The screen walks the jump history, the back chip and read aloud with these: the panel may be shut.
  const controls = p.controls;
  useLayoutEffect(() => {
    if (controls)
      controls.current = {
        goTo,
        page: current,
        at: () => {
          const a = lastPlace.current;
          return a && a[0] === current ? current + Math.min(a[1], 0.999) : current;
        },
      };
  });
  const closeToneMenu = useCallback(() => setToneMenu(false), []);
  const closeMoreMenu = useCallback(() => setMoreMenu(false), []);
  const closeViewMenu = useCallback(() => setViewMenu(false), []);
  const closeJump = useCallback(() => setJumpOpen(false), []);
  // The tone button opens its menu on a tap (the N key still switches day and night at once).
  // Ten taps in a row bring out the secret ink (secretInk.ts).
  const streak = useRef<TapStreak>({ n: 0, at: 0 });
  const [reveal, setReveal] = useState<{ x: number; y: number } | null>(null);
  const onToneClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    const tap = secretTap(streak.current, e.timeStamp || performance.now());
    streak.current = tap.s;
    const btn = e.currentTarget;
    if (tap.action === "wait") return;
    if (tap.action === "hint") {
      // Restart the wobble on every tap.
      btn.classList.remove("tone-nudge");
      void btn.offsetWidth;
      btn.classList.add("tone-nudge");
      return;
    }
    if (tap.action === "unlock") {
      btn.classList.remove("tone-nudge");
      secretSession.found = true;
      haptic(40);
      if (reducedMotion()) return setSecret(true);
      const b = btn.getBoundingClientRect();
      return setReveal({ x: b.left + b.width / 2, y: b.top + b.height / 2 });
    }
    setToneMenu((o) => !o);
  };
  const endReveal = useCallback(() => setReveal(null), []);
  const showSecret = useCallback(() => setSecret(true), [setSecret]);
  // The ⋯ menu: phones and upright tablets fold full screen, share and convert into it (wider
  // screens show them as buttons, .fold-md); printing lives there on every screen.
  const folded = window.matchMedia?.("(max-width: 1023px)").matches ?? false;
  const phone = window.matchMedia?.("(max-width: 719px)").matches ?? false;
  const marked = !!p.bookmarks?.has(current);
  // Groups: this page, how it reads, paper, the file. Shortcuts show where there is a keyboard.
  const mod = isMac() ? "⌘" : "Ctrl+";
  const kb = (k: string) => (folded ? undefined : k);
  const more: MoreItem[] = [
    ...(onBookmark ? [{ group: 1, label: marked ? t.bookmarkRemove : t.bookmarkAdd, icon: marked ? BookmarkMinus : Bookmark, run: () => onBookmark(current), keys: kb(`${mod}D`) }] : []),
    ...(p.onSnapshot ? [{ group: 1, label: t.snapshot, icon: Camera, run: () => setSnap(true) }] : []),
    ...(p.onCopyPageText ? [{ group: 1, label: t.copyPageText, icon: ClipboardCopy, run: () => p.onCopyPageText!(current) }] : []),
    { group: 2, label: t.reflowOpen, icon: TextAlignStart, run: () => setReflow(true) },
    ...(p.onReadAloud ? [{ group: 2, label: t.readAloud, icon: Volume2, run: () => p.onReadAloud!(current) }] : []),
    ...(view !== "single" ? [{ group: 2, label: autoScroll ? t.autoScrollStop : t.autoScroll, icon: ChevronsDown, run: () => setAutoScroll((v) => (v ? 0 : loadAutoScrollSpeed())) }] : []),
    { group: 2, label: t.rotateView, icon: RotateCw, run: rotateView, keys: kb("R") },
    ...(!folded ? [{ group: 2, label: t.kbdTitle, icon: Keyboard, run: () => setKeysHelp(true), keys: "?" }] : []),
    ...(folded ? [{ group: 2, label: t.fullscreen, icon: Maximize, run: () => setFull(true) }] : []),
    // Phones have no View menu: the reading direction (which way the arrows and pages turn) lives here.
    ...(phone
      ? [
          {
            group: 2,
            label: rtl ? t.dirReadLtr : t.dirReadRtl,
            icon: rtl ? ArrowRight : ArrowLeft,
            run: () => {
              rtlKnown.current = true;
              setRtl(!rtl);
            },
          },
        ]
      : []),
    ...(p.onPrint ? [{ group: 3, label: t.print, icon: Printer, run: () => p.onPrint!(), keys: kb(`${mod}P`) }] : []),
    ...(p.onPrint && p.printClean ? [{ group: 3, label: t.printNoComments, icon: MessageSquareOff, run: () => p.onPrint!({ comments: false }) }] : []),
    ...(folded && p.onShare ? [{ group: 4, label: t.share, icon: Share2, run: p.onShare }] : []),
    ...(folded && p.onConvert ? [{ group: 4, label: t.convertThis, icon: FileOutput, run: p.onConvert }] : []),
    ...(p.onReveal ? [{ group: 4, label: t.showInFolder, icon: FolderOpen, run: p.onReveal }] : []),
  ];

  return (
    <div className={full ? "reader full" : leavingBars ? "reader leaving-bars" : "reader"}>
      {snap && p.onSnapshot && (
        <Snapshot
          doc={p.doc}
          turn={turn}
          onCancel={endSnap}
          onMiss={() => p.onSnapshotMiss?.()}
          onDone={(png, page, copied) => {
            setSnap(false);
            p.onSnapshot!(png, page, copied);
          }}
        />
      )}
      {!full && p.tabs}
      <Presence show={fullHint}>
        <p className="full-hint" role="status">
          {t.fullHint}
        </p>
      </Presence>
      <Presence show={keysHelp} modal>
        <ShortcutsDialog sections={readerShortcuts(t)} onClose={() => setKeysHelp(false)} />
      </Presence>
      {full && (
        <button className="icon-btn reader-unfull" onClick={() => setFull(false)} title={`${t.exitFullscreen} (Esc)`} aria-label={t.exitFullscreen}>
          <Minimize size={ICON.md} />
        </button>
      )}
      {autoScroll > 0 && (
        <div className="speech-bar auto-scroll-bar" role="group" aria-label={t.autoScroll}>
          <ChevronsDown size={ICON.sm} aria-hidden />
          <span className="speech-msg">{t.autoScrollSpeed(autoScroll)}</span>
          <button className="icon-btn" aria-label={t.autoScrollSlower} title={t.autoScrollSlower} disabled={autoScroll <= 1} onClick={() => setAutoScroll((v) => Math.max(1, v - 1))}>
            <Minus size={ICON.sm} />
          </button>
          <button className="icon-btn" aria-label={t.autoScrollFaster} title={t.autoScrollFaster} disabled={autoScroll >= 4} onClick={() => setAutoScroll((v) => Math.min(4, v + 1))}>
            <Plus size={ICON.sm} />
          </button>
          <button className="icon-btn" aria-label={t.autoScrollStop} title={t.autoScrollStop} onClick={() => setAutoScroll(0)}>
            <X size={ICON.sm} />
          </button>
        </div>
      )}
      <header className="reader-bar" ref={bar}>
        {/* How far through the document you are: a hairline along the bar. */}
        {n > 1 && <span className="reader-progress" style={{ "--progress": current / n } as CSSProperties} aria-hidden />}
        {/* A group only on phones, where the bar is three columns: these, the page chip, the tools. */}
        <div className="reader-start">
          <button className="icon-btn" onClick={p.onClose} title={t.close} aria-label={t.close}>
            <X size={ICON.md} />
          </button>
          {p.panel && (
            <button
              className="icon-btn"
              onClick={p.onPanelToggle}
              aria-pressed={!!p.panelOpen}
              title={t.panel}
              aria-label={t.panel}
            >
              <PanelLeft size={ICON.md} className="flip-rtl" />
            </button>
          )}
        </div>
        <span className="reader-name" title={p.name}>
          <FileName name={p.name} />
        </span>
        <div className="tone-wrap page-chip-wrap phone-only">
          <button
            className="page-chip"
            aria-haspopup="dialog"
            aria-expanded={jumpOpen}
            onClick={() => setJumpOpen((o) => !o)}
            aria-label={`${t.goToPage}: ${current} ${t.pageOf(n)}${label ? `, ${t.pagePrinted(label)}` : ""}`}
          >
            <span dir="ltr">
              <b>{current}</b> / {n}
            </span>
          </button>
          <Presence show={jumpOpen}>
            <PageJump current={current} total={n} labels={p.labels} rtl={rtl} onGo={jumpTo} onClose={closeJump} />
          </Presence>
        </div>
        <div className="reader-page desk-only">
          <input
            ref={pageBox}
            value={pageInput}
            inputMode="numeric"
            aria-label={t.goToPage}
            onChange={(e) => setPageInput(p.labels ? e.target.value.slice(0, 12) : e.target.value.replace(/[^\d٠-٩۰-۹]/g, ""))}
            onFocus={(e) => e.target.select()}
            onKeyDown={(e) => e.key === "Enter" && submitPage()}
            onBlur={submitPage}
            style={{ width: `${Math.max(2, String(n).length) + 1.5}ch` }}
          />
          <span>{t.pageOf(n)}</span>
          {label && (
            <span className="page-label" title={t.pagePrinted(label)} dir="auto">
              ({label})
            </span>
          )}
        </div>
        <div className="reader-tools">
          <button className="icon-btn zoom-ctl" onClick={() => zoomBy(1 / ZOOM_STEP)} title={t.zoomOut} aria-label={t.zoomOut}>
            <ZoomOut size={ICON.md} />
          </button>
          {/* The zoom: press for the usual steps, the page width or the whole page. */}
          <div className="tone-wrap zoom-ctl">
            <button
              className="zoom-value"
              aria-haspopup="menu"
              aria-expanded={zoomMenu}
              onClick={() => setZoomMenu((o) => !o)}
              // A double click puts the page back to the width of the window.
              onDoubleClick={() => {
                setZoomMenu(false);
                setFit("width");
              }}
              title={t.zoomChoose}
              aria-label={`${t.zoomChoose}: ${Math.round(scale * 100)}%`}
            >
              {Math.round(scale * 100)}%
            </button>
            <Presence show={zoomMenu}>
              <MoreMenu label={t.zoomChoose} items={zoomItems} onClose={closeZoomMenu} />
            </Presence>
          </div>
          <button className="icon-btn zoom-ctl" onClick={() => zoomBy(ZOOM_STEP)} title={t.zoomIn} aria-label={t.zoomIn}>
            <ZoomIn size={ICON.md} />
          </button>
          <span className="bar-sep" />
          <div className="tone-wrap view-switch">
            <button
              className="btn btn-ghost btn-sm view-btn"
              aria-haspopup="menu"
              aria-expanded={viewMenu}
              onClick={() => setViewMenu((o) => !o)}
              title={`${t.viewMode}: ${views.find(([v]) => v === view)?.[2]}`}
              aria-label={`${t.viewMode}: ${views.find(([v]) => v === view)?.[2]}`}
            >
              <ViewIcon size={ICON.md} aria-hidden />
              <span>{t.viewMode}</span>
              <ChevronDown size={ICON.sm} aria-hidden />
            </button>
            <Presence show={viewMenu}>
              <MoreMenu label={t.viewMode} items={viewItems} onClose={closeViewMenu} />
            </Presence>
          </div>
          <div className="tone-wrap">
            <button
              className="icon-btn"
              aria-haspopup="menu"
              aria-expanded={toneMenu}
              onClick={onToneClick}
              title={`${t.pageTone}: ${toneLabel} (N)`}
              aria-label={`${t.pageTone}: ${toneLabel}`}
            >
              {/* The current colour; it spins in when it changes. */}
              <span key={secret ? "secret" : tone} className="tone-swap">
                {secret ? (
                  <Flame size={ICON.md} />
                ) : tone === "sepia" ? (
                  <Coffee size={ICON.md} />
                ) : tone === "contrast" ? (
                  <Contrast size={ICON.md} />
                ) : tone === "auto" ? (
                  <SunMoon size={ICON.md} />
                ) : tone === "night" ? (
                  <Moon size={ICON.md} />
                ) : (
                  <Sun size={ICON.md} />
                )}
              </span>
            </button>
            <Presence show={toneMenu}>
              <ToneMenu
                tone={tone}
                shown={shown}
                level={level}
                warm={warm}
                sepiaLevel={sepiaLevel}
                secret={secretSession.found ? secret : null}
                onSecret={() => setSecret(true)}
                onSepiaLevel={(v) => pickNight({ sepiaLevel: v })}
                onTone={(v) => pickNight({ tone: v })}
                onLevel={(v) => pickNight({ level: v })}
                onWarm={(v) => pickNight({ warm: v })}
                onClose={closeToneMenu}
              />
            </Presence>
            {reveal && <SecretReveal x={reveal.x} y={reveal.y} onCovered={showSecret} onDone={endReveal} />}
          </div>
          <button
            className="icon-btn desk-only fold-md"
            onClick={() => setFull(true)}
            title={`${t.fullscreen} (F11)`}
            aria-label={t.fullscreen}
          >
            <Maximize size={ICON.md} />
          </button>
          {p.onShare && (
            <button className="icon-btn desk-only fold-md" onClick={p.onShare} title={t.share} aria-label={t.share}>
              <Share2 size={ICON.md} />
            </button>
          )}
          {p.onConvert && (
            <button className="icon-btn desk-only fold-md" onClick={p.onConvert} title={t.convertThis} aria-label={t.convertThis}>
              <FileOutput size={ICON.md} />
            </button>
          )}
          <div className="tone-wrap">
            <button
              className="icon-btn"
              aria-haspopup="menu"
              aria-expanded={moreMenu}
              onClick={() => setMoreMenu((o) => !o)}
              title={t.moreActions}
              aria-label={t.moreActions}
            >
              <Ellipsis size={ICON.md} />
            </button>
            <Presence show={moreMenu}>
              <MoreMenu items={more} onClose={closeMoreMenu} />
            </Presence>
          </div>
          {p.onEdit && (
            <button className="btn btn-ghost btn-sm reader-edit" onClick={() => p.onEdit?.({ page: current, marks: [] })} title={t.edit} aria-label={t.edit}>
              <PenLine size={ICON.sm} />
              <span>{t.edit}</span>
            </button>
          )}
        </div>
      </header>
      {p.notice}

      <div className="reader-body">
        {/* How far through the file you are: a hairline over the top of the pages. */}
        <div className="read-progress" ref={progress} aria-hidden style={{ "--p": view === "single" ? current / n : 0 } as CSSProperties} />
        <Presence show={!!(p.panel && p.panelOpen)}>
          {p.panel && <aside className="reader-panel">{p.panel(api)}</aside>}
        </Presence>
        <div
          ref={scroller}
          className={`reader-scroll${toneClass}`}
          onScroll={onScroll}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          // Arrow keys belong to page navigation; the scroller itself still scrolls with wheel/touch.
          tabIndex={-1}
        >
          {!sizes && (
            <div className="reader-loading" role="status" aria-label={t.loading}>
              <div className="page-skeleton" />
            </div>
          )}
          {sizes && (
            <div
              ref={pagesEl}
              className="pages"
              style={{
                height: view === "single" ? (rowHeights[rowOf(current)] ?? 0) + PAD * 2 : total + PAD * 2,
              }}
            >
              {shownRows.map((r) => {
                const row = rows[r];
                if (!row) return null;
                // In single view only the current page shows; its neighbours wait, drawn, out of sight.
                const waiting = view === "single" && r !== rowOf(current);
                return (
                  <div
                    key={row.join("-")}
                    className="page-row"
                    aria-hidden={waiting || undefined}
                    style={{
                      top: (view === "single" ? 0 : tops[r]) + PAD,
                      height: rowHeights[r],
                      flexDirection: rtl ? "row-reverse" : "row",
                      ...(waiting ? { visibility: "hidden" as const } : {}),
                    }}
                  >
                    {row.map((pg) => (
                      <PageView
                        key={pg}
                        doc={doc}
                        pageNumber={pg}
                        scale={scales[r]}
                        near={onScreen.has(r)}
                        night={night}
                        width={sizes[pg - 1].w * scales[r]}
                        height={sizes[pg - 1].h * scales[r]}
                        highlights={p.highlights?.get(pg) ?? NO_HIGHLIGHTS}
                        onSize={onPageSize}
                        onGoTo={onPageLink}
                        marked={!!p.bookmarks?.has(pg)}
                        turn={turn}
                        layersKey={p.layersKey}
                      />
                    ))}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
      {reflow && (
        <ReflowView
          doc={doc}
          start={current}
          labels={p.labels}
          toneClass={toneClass}
          onCopy={p.onCopyText}
          onClose={(page) => {
            setReflow(false);
            if (page !== current) goTo(page);
          }}
        />
      )}
      <SelectionMenu
        host={pagesEl}
        doc={doc}
        turn={turn}
        onMark={p.onEdit && ((m) => p.onEdit?.({ page: m.page + 1, marks: [m] }))}
        onSearch={p.onSearchText}
        onSpeak={p.onSpeakText}
      />
    </div>
  );
}

const NO_HIGHLIGHTS: HighlightRect[] = [];

/** The page at a point on screen (or the nearest one) and how far across it the point is (0–1). */
function pageUnder(pages: HTMLElement, x: number, y: number): { page: string; fx: number } | null {
  let best: { page: string; fx: number; d: number } | null = null;
  for (const el of pages.querySelectorAll<HTMLElement>(".page")) {
    const b = el.getBoundingClientRect();
    if (!b.width) continue;
    const d = Math.hypot(Math.max(b.left - x, 0, x - b.right), Math.max(b.top - y, 0, y - b.bottom));
    if (!best || d < best.d) best = { page: el.dataset.page ?? "", fx: Math.min(1, Math.max(0, (x - b.left) / b.width)), d };
    if (d === 0) break;
  }
  return best && { page: best.page, fx: best.fx };
}

/** Whether the app is in its dark theme right now (App.tsx sets `data-theme` on the root). */
function useAppDark(): boolean {
  const read = () => typeof document !== "undefined" && document.documentElement.dataset.theme === "dark";
  const [dark, setDark] = useState(read);
  useEffect(() => {
    const mo = new MutationObserver(() => setDark(read()));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => mo.disconnect();
  }, []);
  return dark;
}
