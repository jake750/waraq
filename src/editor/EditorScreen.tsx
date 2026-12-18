import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type RefObject } from "react";
import { copyText } from "../ui/clipboard";
import { cycleMark } from "./cycle";
import { Initials, InsertCaret, MarkerPen, RedactBar, ReplaceText, WavyUnderline } from "./toolIcons";
import { MORE_TOOLS, SIGN_TOOLS, SLOTS, loadSlots, remember as rememberSlot, saveSlots, slotPress, slotTool, type SlotId } from "./toolbar";
import MoreMenu, { type MoreItem } from "../reader/MoreMenu";
import { PHONE_MAX, usePhone } from "../ui/breakpoints";
import { loadColorNames, meaningOf, saveColorNames } from "./colorNames";
import { isMac } from "../platform";
import { onRovingFocus, onRovingKey } from "../ui/roving";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { PDFDocument } from "pdf-lib";
import {
  AlignCenter,
  AlignJustify,
  PilcrowLeft,
  PilcrowRight,
  AlignLeft,
  AlignRight,
  BoxSelect,
  BringToFront,
  Eraser,
  PaintBucket,
  Stamp,
  CalendarDays,
  Copy,
  Circle,
  ClipboardList,
  Highlighter,
  ImagePlus,
  Minus,
  MousePointer2,
  MoveUpRight,
  Pencil,
  PencilLine,
  Redo2,
  SendToBack,
  Signature,
  Square,
  StickyNote,
  Strikethrough,
  Cloud,
  Link2,
  MessageSquareQuote,
  Ruler,
  Pentagon,
  Waypoints,
  TextCursorInput,
  RectangleEllipsis,
  Paperclip,
  Trash2,
  Type,
  Underline,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
  TriangleAlert,
  Check,
  Dot,
  MessageSquarePlus,
  MessagesSquare,
  Ellipsis,
  type LucideIcon,
} from "lucide-react";
import Presence from "../ui/Presence";
import { useT } from "../i18n";
import { loadToolOpts, saveToolOpts } from "../prefs";
import { BACK_DIALOG, useBack } from "../shell/back";
import { openPdf } from "../pdf/openPdf";
import { pageLayout, type PageLayout } from "../text/search";
import { docKey, folderOf, suffixName, type DocRef } from "../files/docRef";
import { appKV } from "../files/kv";
import { DraftStore, type Draft } from "./drafts";
import { saveOutput } from "../convert/native";
import { asConvertError } from "../convert/errors";
import type { Saved } from "../convert/queue";
import { Results } from "../tools/ToolsScreen";
import { emptyHistory, historyReduce } from "./history";
import { COLORS, MID_WEIGHT, css, hexOf, isMarkup, linkText, newId, rgbOf, type Mark, type Rect, type Rgb, type Unit, type MeasureKind } from "./marks";
import { duplicateMark, fitBox, moveMark, screenToUser, spanRect } from "./geometry";
import { clearedValues, listFields, fillFields, type Field, type FieldValue } from "./forms";
import { runCalcs } from "./calc";
import { MEMORY_KEY, quickFill, remember, type FormMemory } from "./formMemory";
import { writeMarks } from "./write";
import { redactPdf } from "./redact";
import { redactionsFor } from "./findRedact";
import { replaceAll } from "./findReplace";
import { fittedSize, fontNameIn, pageColours } from "./retext";
import { fromXfdf, toXfdf } from "./xfdf";
import { rasterizePage } from "./rasterize";
import { paragraphRtl } from "./bidi";
import { importAnnots } from "./annots";
import { editorFonts } from "./fonts";
import EditorPage, { FILL_TOOLS, TEXT_TOOLS, markerWidth, type Tool } from "./EditorPage";
import SignaturePad, { type Signature as Sig } from "./SignaturePad";
import LinkDialog from "./LinkDialog";
import FieldDialog from "./FieldDialog";
import { marksToXfdf, xfdfToMarks } from "./xfdfAnnots";
import { commentSummary, type PageShot, type SummaryStrings } from "./summary";
import { kindLabel } from "./MarksPanel";
import { pageCanvas } from "../pdf/pageCanvas";
import FormsPanel from "./FormsPanel";
import MarksPanel from "./MarksPanel";
import { STAMPS, STAMP_COLORS, renderStamp } from "./stamps";
import { todayLabel } from "./date";
import "./editor.css";
import { ICON } from "../shell/icons";
import FileName from "../ui/FileName";
import { TOOL_KEYS, shortcutKey, toolForKey, toolTitle } from "./toolKeys";
import ShortcutsDialog, { editorShortcuts, toolKeyRows } from "../shell/Shortcuts";

/** `pdf`: `bytes` already parsed by pdf-lib (the opener checks them), used once instead of a new parse. */
export type EditSource = {
  ref: DocRef;
  name: string;
  bytes: Uint8Array;
  pdf?: PDFDocument;
  /** Coming from the reader: the page to show (0-based) and marks made there, added as unsaved work. */
  start?: { page: number; marks: Mark[] };
};

// A parsed source is changed by importAnnots, so it may be used only once (StrictMode runs effects twice).
const usedParses = new WeakSet<PDFDocument>();
function takeParsed(src: EditSource): PDFDocument | undefined {
  if (!src.pdf || usedParses.has(src.pdf)) return undefined;
  usedParses.add(src.pdf);
  return src.pdf;
}
type Props = {
  src: EditSource;
  onClose(): void;
  onToast(msg: string, undo?: () => void): void;
  /** Set by the editor: the app calls it before going elsewhere (the sidebar, a dropped file). */
  leaveGuard?: RefObject<((go: () => void) => void) | null>;
};

const GAP = 16;

/** A callback that never changes identity but always runs the latest `fn` (so memo'd pages don't re-render). */
function useStable<A extends unknown[], R>(fn: (...a: A) => R): (...a: A) => R {
  const ref = useRef(fn);
  ref.current = fn;
  return useCallback((...a: A) => ref.current(...a), []);
}
const STROKES = [1.5, 3, 6];
const SIZES = [11, 14, 20, 28];
const isPhone = () => window.matchMedia?.("(max-width: 719px)").matches ?? false;
const ZOOM_MIN = 0.5;
const ZOOM_MAX = 5; // same as the reader
const clampZoom = (z: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, +z.toFixed(3)));
/** How much a pinch scales the pages now: fingers `d0` apart at the start and `d` now, at zoom `z`, within the zoom limits. */
export const pinchFactor = (z: number, d: number, d0: number) => clampZoom((z * d) / (d0 || 1)) / z;
/** Each tool keeps its own colour: yellow highlights don't turn the pen or a strike-through yellow. */
const TOOL_COLORS: Record<Tool, Rgb> = {
  select: COLORS.black,
  retext: COLORS.black,
  highlight: COLORS.yellow,
  underline: COLORS.blue,
  strike: COLORS.red,
  replace: COLORS.red,
  squiggly: COLORS.red,
  caret: COLORS.blue,
  cloud: COLORS.red,
  link: COLORS.blue,
  callout: COLORS.black,
  measure: COLORS.blue,
  field: [0.45, 0.3, 0.8],
  polygon: COLORS.red,
  polyline: COLORS.red,
  ink: COLORS.blue,
  marker: COLORS.yellow,
  eraser: COLORS.black,
  rect: COLORS.red,
  redact: [0, 0, 0],
  ellipse: COLORS.red,
  line: COLORS.red,
  arrow: COLORS.red,
  text: COLORS.black,
  note: COLORS.yellow,
  date: COLORS.black,
  check: COLORS.black,
  cross: COLORS.black,
  dot: COLORS.black,
};
/** No form answers yet: one shared object, so "nothing changed" compares equal. */
const NO_VALUES: Record<string, FieldValue> = {};
const STROKED: Mark["kind"][] = ["ink", "rect", "ellipse", "line", "arrow"];
const FILLED: Mark["kind"][] = ["rect", "ellipse"];
/** Text markups take a size too: how much of the line a highlight paints, how thick a line is. */
const MARKUPS: Mark["kind"][] = ["highlight", "underline", "strike", "squiggly"];
/** Tools whose marks have a size. */
const SIZED: string[] = [...STROKED, ...MARKUPS, "replace", "marker", "cloud", ...FILL_TOOLS];
const FILLS = [0, 0.25, 1];
const OPACITIES = [1, 0.6, 0.3];
type Align = "start" | "center" | "end" | "justify";
const next = <T,>(list: readonly T[], v: T) => list[(list.indexOf(v) + 1) % list.length];
/** A see-through ink stroke is the highlighter pen's: its thickness buttons stand for wider strokes. */
const isMarker = (m: Mark | null) => m?.kind === "ink" && (m.opacity ?? 1) < 1 && m.width >= 8;
const sameColor = (a: Rgb, b: Rgb) => a.every((v, i) => Math.abs(v - b[i]) < 1e-6);

/** Image bytes as PNG or JPEG (other formats are redrawn to PNG), with their pixel size. */
async function readImage(file: File): Promise<{ bytes: Uint8Array; fmt: "png" | "jpg"; w: number; h: number }> {
  const raw = new Uint8Array(await file.arrayBuffer());
  const bmp = await createImageBitmap(new Blob([raw]));
  const { width: w, height: h } = bmp;
  const png = raw[0] === 0x89 && raw[1] === 0x50;
  const jpg = raw[0] === 0xff && raw[1] === 0xd8;
  if (png || jpg) {
    bmp.close();
    return { bytes: raw, fmt: png ? "png" : "jpg", w, h };
  }
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  c.getContext("2d")!.drawImage(bmp, 0, 0);
  bmp.close();
  const blob = await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("encode"))), "image/png"));
  return { bytes: new Uint8Array(await blob.arrayBuffer()), fmt: "png", w, h };
}

export default function EditorScreen({ src, onClose, onToast, leaveGuard }: Props) {
  const t = useT();
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [sizes, setSizes] = useState<{ w: number; h: number }[]>([]);
  /** Each loaded page's turn (/Rotate), so arrow keys move marks the way they point on screen. */
  const turns = useRef<number[]>([]);
  const [hist, dispatch] = useReducer(historyReduce, emptyHistory);
  const [tool, setTool] = useState<Tool>("select");
  // The tool each folded button (highlight, pen, shapes) last stood for, kept between visits.
  const [slots, setSlots] = useState(loadSlots);
  // What each colour means to this reader ("Dialogue"): kept on the device, shown wherever marks are listed.
  const [colorNames, setColorNames] = useState(loadColorNames);
  // The open toolbar menu: a slot's tools, or the Sign or More menu; `at` is where it opens.
  const [toolMenu, setToolMenu] = useState<{ id: SlotId | "sign" | "more"; at: { x: number; y: number } | null } | null>(null);
  const [colors, setColors] = useState(TOOL_COLORS);
  const color = colors[tool];
  const [stroke, setStroke] = useState(STROKES[1]);
  const [erasePart, setErasePart] = useState(() => loadToolOpts("eraser", { part: true }).part);
  const [textSize, setTextSize] = useState(SIZES[1]);
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [fields, setFields] = useState<Field[]>([]);
  const [values, setValues] = useState<Record<string, FieldValue>>(NO_VALUES);
  // Answers remembered on this device for quick fill (loaded when the form panel opens).
  const [memory, setMemory] = useState<FormMemory>({});
  const keepAnswers = () => {
    const next = remember(memory, fields, values);
    if (JSON.stringify(next) === JSON.stringify(memory)) return;
    setMemory(next);
    appKV().set(MEMORY_KEY, next).catch(() => {});
  };
  // Calculated fields follow the others (standard calculations only: the file's scripts never run).
  useEffect(() => {
    const got = runCalcs(fields, values);
    if (Object.keys(got).length) setValues((old) => ({ ...old, ...got }));
  }, [fields, values]);
  const [formsOpen, setFormsOpen] = useState(false);
  useEffect(() => {
    if (!formsOpen) return;
    let live = true;
    appKV()
      .get<FormMemory>(MEMORY_KEY)
      .then((m) => live && m && setMemory(m))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [formsOpen]);
  const [marksOpen, setMarksOpen] = useState(false);
  // Under its button, or (`up`, phones, where the tools sit at the bottom) above it.
  const [stampMenu, setStampMenu] = useState<{ x: number; y: number; up?: boolean } | null>(null);
  const phone = usePhone();
  // How new shapes, lines and drawings look; the style buttons change these and the selected mark.
  const [fill, setFill] = useState(0);
  const [dash, setDash] = useState(false);
  const [findQ, setFindQ] = useState("");
  const [replQ, setReplQ] = useState("");
  const [wholeWord, setWholeWord] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const [opacity, setOpacity] = useState(1);
  const [align, setAlign] = useState<Align>("start");
  /** Writing direction for new text boxes (null: from what is typed). */
  const [textDir, setTextDir] = useState<"rtl" | "ltr" | null>(null);
  // Which pad is open: a signature or initials (placed smaller).
  const [signing, setSigning] = useState<false | "signature" | "initials">(false);
  const attachInput = useRef<HTMLInputElement>(null);
  // The measure tool's unit: centimetres unless the app speaks English in the US.
  const [unit, setUnit] = useState<Unit>(() => (navigator.language === "en-US" ? "in" : "cm"));
  const [measureKind, setMeasureKind] = useState<MeasureKind>("distance");
  const [saveAsk, setSaveAsk] = useState(false);
  const [keysHelp, setKeysHelp] = useState(false);
  const [flatten, setFlatten] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [cleanAt, setCleanAt] = useState<{ marks: Mark[]; values: Record<string, FieldValue> }>({ marks: emptyHistory.present, values: NO_VALUES });
  const [leaveAsk, setLeaveAsk] = useState(false);
  // Unsaved work from an earlier session, offered once on open. `undefined` = not looked up yet.
  const [draft, setDraft] = useState<Draft | null | undefined>(undefined);
  const drafts = useMemo(() => new DraftStore(appKV("drafts"), Date.now, appKV()), []);
  const draftKey = useMemo(() => `${docKey(src.ref)}#${src.bytes.length}`, [src]);
  const [width, setWidth] = useState(800);
  const [zoom, setZoom] = useState(1);
  const scroller = useRef<HTMLDivElement>(null);
  const layouts = useRef(new Map<number, Promise<PageLayout>>());
  const fileInput = useRef<HTMLInputElement>(null);
  /** The file as the editor shows it: the original minus the annotations that became marks. */
  const base = useRef(src.bytes);
  const marks = hist.present;
  const dirty = marks !== cleanAt.marks || values !== cleanAt.values;

  useEffect(() => {
    drafts.get(draftKey).then(setDraft, () => setDraft(null));
  }, [drafts, draftKey]);

  // Keeps the work as a draft while there are unsaved changes (not while a restore is still on offer).
  useEffect(() => {
    if (draft !== null) return;
    const id = setTimeout(() => {
      (dirty ? drafts.put(draftKey, marks, values) : drafts.remove(draftKey)).catch(() => {});
    }, 800);
    return () => clearTimeout(id);
  }, [dirty, marks, values, draft, drafts, draftKey]);

  const restoreDraft = () => {
    if (!draft) return;
    // Marks just made in the reader stay on top of the restored work.
    dispatch({ type: "reset", marks: [...draft.marks, ...(src.start?.marks ?? [])] });
    setValues(draft.values);
    setDraft(null);
  };
  const dropDraft = () => {
    drafts.remove(draftKey).catch(() => {});
    setDraft(null);
  };

  // Open the document and read its page sizes and form fields.
  useEffect(() => {
    let alive = true;
    let d: PDFDocumentProxy | undefined;
    (async () => {
      // Annotations already in the file become marks; the editor shows and saves the file without them.
      const imp = await importAnnots(src.bytes, takeParsed(src));
      d = await openPdf(imp.bytes, undefined, { fontNames: true }); // a copy: imp.bytes is saved later
      // Every page starts at page 1's size; each page reports its own once it comes near the screen
      // (asking pdf.js for every page up front cost a round trip per page before anything showed).
      const v = (await d.getPage(1)).getViewport({ scale: 1 });
      const first = { w: v.width, h: v.height };
      const s = Array.from({ length: d.numPages }, () => first);
      if (!alive) return;
      base.current = imp.bytes;
      if (imp.marks.length) {
        dispatch({ type: "reset", marks: imp.marks });
        setCleanAt((c) => ({ marks: imp.marks, values: c.values }));
      }
      if (src.start?.marks.length) dispatch({ type: "addMany", marks: src.start.marks });
      setDoc(d);
      setSizes(s);
      const f = await listFields(src.bytes, imp.pdf).catch(() => []);
      if (!alive) return;
      setFields(f);
      if (f.length && !isPhone()) setFormsOpen(true);
    })().catch((e) => {
      if (alive) {
        onToast(t.convertErrors[asConvertError(e, "bad-input").code]);
        onClose();
      }
    });
    editorFonts().catch(() => {});
    return () => {
      alive = false;
      d?.loadingTask.destroy().catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const maxW = Math.max(1, ...sizes.map((s) => s.w));
  // Fit to width, then the user's zoom on top (small text is easier to mark zoomed in).
  const scale = Math.min(1.6, Math.max(0.3, (width - (isPhone() ? 16 : 48)) / maxW)) * zoom;

  // Zooming keeps a spot where it was: the middle of the screen, or the cursor for a wheel zoom.
  const lastScale = useRef(scale);
  const focus = useRef<{ x: number; y: number } | null>(null);
  const stack = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = scroller.current;
    const old = lastScale.current;
    lastScale.current = scale;
    if (stack.current) stack.current.style.transform = ""; // the live zoom is now the real one
    const at = focus.current;
    focus.current = null;
    if (!el || old === scale) return;
    const f = scale / old;
    const x = at?.x ?? el.clientWidth / 2;
    const y = at?.y ?? el.clientHeight / 2;
    el.scrollTop = (el.scrollTop + y) * f - y;
    el.scrollLeft = (el.scrollLeft + x) * f - x;
  }, [scale]);

  // Ctrl + wheel (and a trackpad pinch, which browsers report the same way) zooms the pages.
  // While the wheel turns only a CSS transform changes (no render, no page re-layout); the zoom
  // itself is applied once the wheel has been quiet for a moment.
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let live: { f: number; x: number; y: number } | null = null;
    let settle: ReturnType<typeof setTimeout> | undefined;
    const commit = () => {
      const g = live;
      live = null;
      if (!g) return;
      const z = clampZoom(zoomRef.current * g.f);
      if (z === zoomRef.current) {
        if (stack.current) stack.current.style.transform = "";
        return;
      }
      focus.current = { x: g.x, y: g.y };
      setZoom(z);
    };
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      if (!live) live = { f: 1, x: e.clientX - r.left, y: e.clientY - r.top };
      const z = zoomRef.current;
      live.f = clampZoom(z * live.f * Math.exp(-e.deltaY * 0.0025)) / z;
      const s = stack.current;
      if (s) {
        s.style.transformOrigin = `${el.scrollLeft + live.x}px ${el.scrollTop + live.y}px`;
        s.style.transform = `scale(${live.f})`;
      }
      clearTimeout(settle);
      settle = setTimeout(commit, 160);
    };
    el.addEventListener("wheel", onWheel, { passive: false });

    // Two fingers on a touch screen zoom the same way, around the point between them. Caught on the
    // way down to the page, so the tools never see a pinch: the first finger's stroke is dropped.
    const touches = new Map<number, { x: number; y: number; target: EventTarget | null }>();
    let pinch: { d0: number } | null = null;
    /** The cancel sent to the first finger's tool, which the pinch itself lets pass. */
    const ours = new WeakSet<Event>();
    const spread = () => {
      const [a, b] = [...touches.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== "touch") return;
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY, target: e.target });
      if (touches.size !== 2) return;
      e.stopPropagation();
      const [first] = [...touches.entries()];
      const drop = new PointerEvent("pointercancel", { bubbles: true, pointerId: first[0], pointerType: "touch" });
      ours.add(drop);
      first[1].target?.dispatchEvent(drop);
      const [a, b] = [...touches.values()];
      const r = el.getBoundingClientRect();
      clearTimeout(settle);
      live = { f: 1, x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top };
      pinch = { d0: spread() || 1 };
    };
    const onMove = (e: PointerEvent) => {
      if (!touches.has(e.pointerId)) return;
      touches.set(e.pointerId, { ...touches.get(e.pointerId)!, x: e.clientX, y: e.clientY });
      if (!pinch || !live || touches.size !== 2) return;
      e.stopPropagation();
      e.preventDefault();
      const z = zoomRef.current;
      live.f = pinchFactor(z, spread(), pinch.d0);
      const s = stack.current;
      if (s) {
        s.style.transformOrigin = `${el.scrollLeft + live.x}px ${el.scrollTop + live.y}px`;
        s.style.transform = `scale(${live.f})`;
      }
    };
    const onUp = (e: PointerEvent) => {
      if (ours.has(e) || !touches.delete(e.pointerId)) return;
      if (!pinch) return;
      e.stopPropagation();
      if (touches.size < 2 && live) commit();
      if (touches.size === 0) pinch = null;
    };
    el.addEventListener("pointerdown", onDown, true);
    el.addEventListener("pointermove", onMove, { capture: true, passive: false });
    el.addEventListener("pointerup", onUp, true);
    el.addEventListener("pointercancel", onUp, true);
    return () => {
      clearTimeout(settle);
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("pointerdown", onDown, true);
      el.removeEventListener("pointermove", onMove, true);
      el.removeEventListener("pointerup", onUp, true);
      el.removeEventListener("pointercancel", onUp, true);
    };
  }, []);

  const layout = useCallback(
    (i: number) => {
      if (!doc) return Promise.reject(new Error("no doc"));
      let l = layouts.current.get(i);
      if (!l) layouts.current.set(i, (l = pageLayout(doc, i)));
      return l;
    },
    [doc],
  );
  /**
   * Every page's text, read one page after another. Asking for all of them at once sent pdf.js a
   * text request per page together (a 1000-page file: 1000 pages parsed side by side in its worker).
   */
  const allLayouts = async (): Promise<PageLayout[]> => {
    const out: PageLayout[] = [];
    for (let i = 0; i < sizes.length; i++) out.push(await layout(i).catch(() => ({ text: "", boxes: [] })));
    return out;
  };

  // The page in the middle of the screen: images and signatures go there.
  const currentPage = () => {
    const el = scroller.current;
    if (!el) return 0;
    const mid = el.scrollTop + el.clientHeight / 2;
    let y = GAP;
    for (let i = 0; i < sizes.length; i++) {
      y += sizes[i].h * scale + GAP;
      if (y > mid) return i;
    }
    return Math.max(0, sizes.length - 1);
  };

  const place = async (img: { bytes: Uint8Array; fmt: "png" | "jpg"; w: number; h: number }, max: [number, number]) => {
    if (!doc) return;
    const i = currentPage();
    const page = await doc.getPage(i + 1);
    const vp = page.getViewport({ scale: 1 });
    const c = vp.convertToPdfPoint(vp.width / 2, vp.height / 2) as [number, number];
    const box = fitBox(img.w * 0.75, img.h * 0.75, max[0], max[1], c);
    const id = newId();
    dispatch({ type: "add", mark: { id, page: i, kind: "image", box, bytes: img.bytes, fmt: img.fmt } });
    setTool("select");
    setSelected(id);
  };

  const pickTool = (k: Tool) => {
    setEditing(null);
    setSelected(null);
    setGroupIds([]);
    setTool(k);
    // Nothing on screen shows that a held stroke straightens: say it once.
    if (k === "ink" && !loadToolOpts("penTip", { seen: false }).seen) {
      saveToolOpts("penTip", { seen: true });
      onToast(t.edPenTip);
    }
    setSlots((last) => {
      const next = rememberSlot(last, k);
      if (next !== last) saveSlots(next);
      return next;
    });
  };

  // The selected mark: the colour, thickness and size controls change it.
  const sel = marks.find((x) => x.id === selected) ?? null;
  // Several marks selected together (on one page); `selected` is then empty.
  const [group, setGroupIds] = useState<string[]>([]);
  const groupMarks = useMemo(() => marks.filter((m) => group.includes(m.id)), [marks, group]);
  const setGroup = useStable((ids: string[]) => {
    setSelected(null);
    setEditing(null);
    setGroupIds(ids);
    if (ids.length) setTool("select");
  });
  /** Patches for every grouped mark the change applies to, as one undo step. */
  const groupUpdate = (fn: (m: Mark) => Partial<Mark> | null) => {
    const patches = groupMarks.flatMap((m) => {
      const patch = fn(m);
      return patch ? [{ id: m.id, patch }] : [];
    });
    dispatch({ type: "updateMany", patches });
  };
  // A redaction box is always black: no colour or style to choose.
  // The link area whose target is being typed.
  const linkMark = marks.find((m): m is Extract<Mark, { kind: "rect" | "ellipse" }> => m.id === editing && m.kind === "rect" && !!m.link);
  // The new form field whose kind and name are being chosen.
  const fieldMark = marks.find((m): m is Extract<Mark, { kind: "rect" | "ellipse" }> => m.id === editing && m.kind === "rect" && !!m.field);
  // Redaction boxes and link areas have no look of their own to change.
  const redactSel = sel?.kind === "rect" && (!!sel.redact || !!sel.link || !!sel.field);
  const selColor = sel && "color" in sel && !redactSel ? sel.color : null;

  const chooseColor = (c: Rgb) => {
    if (groupMarks.length) groupUpdate((m) => ("color" in m ? ({ color: c } as Partial<Mark>) : null));
    else if (sel && "color" in sel) {
      dispatch({ type: "update", id: sel.id, patch: { color: c } as Partial<Mark> });
      // The next mark of that kind starts in the same colour.
      if (sel.kind in TOOL_COLORS) setColors((old) => ({ ...old, [sel.kind]: c }));
    } else setColors((old) => ({ ...old, [tool]: c }));
  };

  const chooseStroke = (w: number) => {
    setStroke(w);
    const patch = (m: Mark) =>
      STROKED.includes(m.kind) ? ({ width: isMarker(m) ? markerWidth(w) : w } as Partial<Mark>) : MARKUPS.includes(m.kind) ? ({ weight: w === MID_WEIGHT ? undefined : w } as Partial<Mark>) : null;
    if (groupMarks.length) groupUpdate(patch);
    else if (sel && patch(sel)) dispatch({ type: "update", id: sel.id, patch: patch(sel)! });
  };

  /** Fill, dashes, opacity and text alignment: for the next marks, and the selected one. */
  const chooseLook = (patch: { fill?: number; dash?: boolean; opacity?: number; align?: Align }) => {
    if (patch.fill !== undefined) setFill(patch.fill);
    if (patch.dash !== undefined) setDash(patch.dash);
    if (patch.opacity !== undefined) setOpacity(patch.opacity);
    if (patch.align !== undefined) setAlign(patch.align);
    if (sel) dispatch({ type: "update", id: sel.id, patch: patch as Partial<Mark> });
  };

  /** A new mark from the page, dressed in the current look. */
  /** The page as a picture for the comment summary, and where its points land on it. */
  const shot = async (d: PDFDocumentProxy, i: number): Promise<PageShot> => {
    const page = await d.getPage(i + 1);
    try {
      const vp = page.getViewport({ scale: 1.5 });
      const c = pageCanvas();
      c.width = Math.floor(vp.width);
      c.height = Math.floor(vp.height);
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, c.width, c.height);
      await page.render({ canvas: c, viewport: vp }).promise;
      const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
      c.width = c.height = 0;
      if (!blob) throw new Error("encode failed");
      return { png: new Uint8Array(await blob.arrayBuffer()), w: Math.floor(vp.width), h: Math.floor(vp.height), toPx: (x, y) => vp.convertToViewportPoint(x, y) as [number, number] };
    } finally {
      page.cleanup();
    }
  };
  /** How the summary and the exports name each comment: its kind, its colour's meaning, its state. */
  const listStrings = (): SummaryStrings => ({
    title: t.edSummaryTitle(src.name),
    page: t.edSummaryPage,
    more: t.edSummaryMore,
    label: (m) => [kindLabel(t, m), meaningOf(m, colorNames)].filter(Boolean).join(" · "),
    status: (m) => ((m.kind === "note" || isMarkup(m)) && m.status ? t.edStatusNames[m.status] : null),
  });
  /** The comments as a Word file or plain text, to work from beside one's own draft. */
  const exportComments = async (as: "text" | "word") => {
    try {
      const { commentsAsDocx, commentsAsText } = await import("./exportComments");
      const base = suffixName(src.name, "comments").replace(/\.pdf$/i, "");
      const s =
        as === "word"
          ? await saveOutput(await commentsAsDocx(marks, listStrings()), `${base}.docx`, folderOf(src.ref), "application/vnd.openxmlformats-officedocument.wordprocessingml.document")
          : await saveOutput(new TextEncoder().encode(commentsAsText(marks, listStrings())), `${base}.txt`, folderOf(src.ref), "text/plain");
      onToast(t.savedAs(s.name));
    } catch (e) {
      console.error(e);
      onToast(t.saveFailed);
    }
  };
  const summarize = async (d: PDFDocumentProxy) => {
    setBusy(true);
    try {
      const bytes = await commentSummary(marks, d.numPages, (i) => shot(d, i), await editorFonts(), listStrings());
      const s = await saveOutput(bytes, suffixName(src.name, "comments"), folderOf(src.ref), "application/pdf");
      onToast(t.savedAs(s.name));
    } catch (e) {
      onToast(t.convertErrors[asConvertError(e, "bad-input").code]);
    } finally {
      setBusy(false);
    }
  };
  /** A new mark with the look chosen in the bar (fill, dash, opacity, alignment). */
  const withLook = (m: Mark): Mark => {
    if ((m.kind === "rect" && !m.redact && !m.link && !m.field) || m.kind === "ellipse") return { ...m, fill, dash, opacity };
    if (m.kind === "line" || m.kind === "arrow" || (m.kind === "ink" && m.opacity === undefined)) return { ...m, dash, opacity };
    // A box made from the page's text keeps the paragraph's own alignment.
    if (m.kind === "text" && !m.cover) return { ...m, align, ...(textDir ? { dir: textDir } : {}) };
    return m;
  };
  const addMark = useStable((m: Mark) => dispatch({ type: "add", mark: withLook(m) }));
  /** Several new marks as one step (a callout's box and arrow). */
  const addMarks = useStable((ms: Mark[]) => dispatch({ type: "addMany", marks: ms.map(withLook) }));

  const chooseSize = (n: number) => {
    setTextSize(n);
    if (sel?.kind === "text") dispatch({ type: "update", id: sel.id, patch: { size: n } as Partial<Mark> });
  };

  const remove = useCallback(() => {
    if (group.length) {
      dispatch({ type: "removeMany", ids: group });
      setGroupIds([]);
      return;
    }
    if (!selected) return;
    dispatch({ type: "remove", id: selected });
    setSelected(null);
  }, [selected, group]);

  // Picking a mark (or placing one) hands over to Select, so it can be moved and resized at once.
  const select = useStable((id: string | null) => {
    setGroupIds([]);
    setSelected(id);
    if (id) setTool("select");
  });

  // Copy and paste keep the marks in memory (one, or a whole group); a paste lands on the page in view.
  const clip = useRef<Mark[] | null>(null);
  const copySel = () => {
    if (group.length) clip.current = groupMarks;
    else if (sel) clip.current = [sel];
    return !!(group.length || sel);
  };
  const paste = (page: number) => {
    const from = clip.current;
    if (!from?.length) return;
    if (from.length === 1) return duplicate(from[0], page);
    const copies = from.map((m) => duplicateMark(m, newId(), page));
    dispatch({ type: "addMany", marks: copies });
    setGroup(copies.map((m) => m.id));
  };
  // Tab and Shift+Tab: the next or previous mark on the page in view.
  const cycle = (dir: 1 | -1) => {
    const page = currentPage();
    const next = cycleMark(marks.filter((m) => m.page === page).map((m) => m.id), selected, dir);
    if (!next) return false;
    select(next);
    return true;
  };
  const duplicate = (m: Mark | null, page = m?.page) => {
    if (!m) return;
    const id = newId();
    dispatch({ type: "add", mark: duplicateMark(m, id, page) });
    select(id);
  };
  const duplicateGroup = () => {
    const copies = groupMarks.map((m) => duplicateMark(m, newId()));
    dispatch({ type: "addMany", marks: copies });
    setGroup(copies.map((m) => m.id));
  };
  const moveMany = useStable((ids: string[], dx: number, dy: number) =>
    dispatch({ type: "updateMany", patches: marks.filter((m) => ids.includes(m.id)).map((m) => ({ id: m.id, patch: moveMark(m, dx, dy) })) }),
  );
  const updateMark = useCallback((id: string, patch: Partial<Mark>) => dispatch({ type: "update", id, patch }), []);
  const removeMark = useCallback((id: string) => dispatch({ type: "remove", id }), []);
  const removeMarks = useCallback((ids: string[]) => dispatch({ type: "removeMany", ids }), []);
  const eraseMarks = useCallback((ids: string[], cut: Mark[]) => dispatch({ type: "erase", ids, marks: cut }), []);
  /** A page's real size, once it has loaded (pages start at page 1's size). */
  const pageSize = useCallback((i: number, w: number, h: number, rotate: number) => {
    turns.current[i] = rotate;
    setSizes((old) => {
      if (!old[i] || (Math.abs(old[i].w - w) < 0.5 && Math.abs(old[i].h - h) < 0.5)) return old;
      const next = old.slice();
      next[i] = { w, h };
      return next;
    });
  }, []);
  /** Everything on one page selected together (how a phone selects several marks). */
  const selectPage = (page: number) => {
    const ids = marks.filter((m) => m.page === page).map((m) => m.id);
    if (ids.length > 1) setGroup(ids);
    else select(ids[0] ?? null);
  };
  const editSelected = () => sel && (sel.kind === "text" || sel.kind === "note" || isMarkup(sel)) && setEditing(sel.id);

  const leave = () => (dirty ? setLeaveAsk(true) : onClose());
  // Leaving another way than the editor's own close (the sidebar, a dropped or shared file):
  // with unsaved changes, ask first, then carry on to where the user was going.
  const pendingGo = useRef<(() => void) | null>(null);
  // "• name — Waraq" while there are unsaved changes, as desktop editors mark them.
  useEffect(() => {
    document.title = `${dirty ? "• " : ""}${src.name} — ${t.appName}`;
  }, [dirty, src.name, t]);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  useEffect(() => {
    if (!leaveGuard) return;
    leaveGuard.current = (go) => {
      if (!dirtyRef.current) return go();
      pendingGo.current = go;
      setLeaveAsk(true);
    };
    return () => {
      leaveGuard.current = null;
    };
  }, [leaveGuard]);
  const keepEditing = () => {
    pendingGo.current = null;
    setLeaveAsk(false);
  };

  // Android back: close what's open on top, otherwise leave (asking first if there are changes).
  useBack(true, leave);
  useBack(formsOpen, () => setFormsOpen(false), BACK_DIALOG);
  useBack(marksOpen, () => setMarksOpen(false), BACK_DIALOG);
  useBack(!!stampMenu, () => setStampMenu(null), BACK_DIALOG);
  useBack(saveAsk, () => !busy && setSaveAsk(false), BACK_DIALOG);
  useBack(leaveAsk, keepEditing, BACK_DIALOG);

  // Arrow keys nudge the selected mark (one point, ten with Shift).
  const nudge = (dx: number, dy: number) => {
    const page = groupMarks[0]?.page ?? sel?.page;
    if (page === undefined) return;
    // dx, dy are on screen; a turned page's own axes point another way.
    const [ux, uy] = screenToUser(dx, dy, turns.current[page] ?? 0);
    if (groupMarks.length) moveMany(group, ux, uy);
    else if (sel) dispatch({ type: "update", id: sel.id, patch: moveMark(sel, ux, uy) });
  };

  // Keyboard: undo/redo, delete, escape, nudge.
  // `blocked`: a dialog (save, leave, signature) or a save in progress owns the keyboard.
  const keyState = () => ({ askSave: () => dirty && setSaveAsk(true), showKeys: () => setKeysHelp(true), pickTool, blocked: saveAsk || leaveAsk || signing || busy || keysHelp, remove, leave, editing, nudge, hasSel: !!sel || group.length > 0, sel, grouped: group.length > 0, duplicate, duplicateGroup, editSelected, selectPage, page: () => currentPage(), copySel, paste, cycle, numPages: sizes.length, tool, toSelect: () => pickTool("select"), findReplace: () => {
      pickTool("retext");
      // The box appears with the tool: focus it on the next frame.
      requestAnimationFrame(() => document.querySelector<HTMLInputElement>(".ed-replace input")?.focus());
    }, goPage: (d: number) => scrollToPage(Math.min(Math.max(0, currentPage() + d), sizes.length - 1)) });
  const keys = useRef(keyState());
  keys.current = keyState();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest("input, textarea, select, [contenteditable]")) return;
      if (keys.current.blocked) return;
      const mod = e.ctrlKey || e.metaKey;
      const k = shortcutKey(e);
      const picked = toolForKey(e.code, { ctrl: e.ctrlKey, meta: e.metaKey, alt: e.altKey });
      if (mod && e.code === "KeyS") {
        e.preventDefault();
        keys.current.askSave();
      } else if (mod && (e.code === "KeyF" || e.code === "KeyH")) {
        // Find and replace (the "Change text" tool), as in any editor.
        e.preventDefault();
        keys.current.findReplace();
      } else if (mod && (e.key === "=" || e.key === "+" || e.key === "-" || e.key === "0")) {
        // Zoom as in the reader: Ctrl + / − and Ctrl 0 back to the width of the window.
        e.preventDefault();
        if (e.key === "0") setZoom(1);
        else setZoom((z) => clampZoom(e.key === "-" ? z / 1.25 : z * 1.25));
      } else if (!mod && (e.key === "PageDown" || e.key === "PageUp") && !keys.current.hasSel) {
        e.preventDefault();
        keys.current.goPage(e.key === "PageDown" ? 1 : -1);
      } else if (e.key === "?") {
        e.preventDefault();
        keys.current.showKeys();
      } else if (picked && !keys.current.editing) {
        e.preventDefault();
        keys.current.pickTool(picked);
      } else if (mod && k === "z") {
        e.preventDefault();
        dispatch({ type: e.shiftKey ? "redo" : "undo" });
      } else if (mod && k === "y") {
        e.preventDefault();
        dispatch({ type: "redo" });
      } else if (mod && k === "a") {
        e.preventDefault();
        keys.current.selectPage(keys.current.page());
      } else if (mod && k === "d") {
        e.preventDefault();
        if (keys.current.grouped) keys.current.duplicateGroup();
        else keys.current.duplicate(keys.current.sel);
      } else if (mod && k === "c" && keys.current.hasSel) {
        keys.current.copySel();
      } else if (mod && k === "x" && keys.current.hasSel) {
        // Cut: copied, then taken off the page (Undo brings it back).
        e.preventDefault();
        if (keys.current.copySel()) keys.current.remove();
      } else if (mod && k === "v" && clip.current) {
        e.preventDefault();
        keys.current.paste(keys.current.page());
      } else if (!mod && e.key === "Tab" && !keys.current.editing && (target === document.body || target.closest(".ed-pages"))) {
        // Tab moves the selection through the marks on the page; with none there, focus moves on as usual.
        if (keys.current.cycle(e.shiftKey ? -1 : 1)) e.preventDefault();
      } else if (!mod && (e.key === "Home" || e.key === "End") && !keys.current.hasSel) {
        e.preventDefault();
        keys.current.goPage(e.key === "Home" ? -Infinity : Infinity);
      } else if (mod && (k === "]" || k === "[") && keys.current.sel) {
        e.preventDefault();
        dispatch({ type: "reorder", id: keys.current.sel.id, to: k === "]" ? "front" : "back" });
      } else if (e.key === "Enter" && keys.current.sel) {
        e.preventDefault();
        keys.current.editSelected();
      } else if (e.key === "Delete" || e.key === "Backspace") keys.current.remove();
      else if (e.key === "Escape") {
        // Escape lets go of the selection; with nothing selected, it goes back to the Select tool.
        if (!keys.current.hasSel && keys.current.tool !== "select") keys.current.toSelect();
        setSelected(null);
        setGroupIds([]);
      }
      else if (keys.current.hasSel && e.key.startsWith("Arrow")) {
        e.preventDefault();
        const d = e.shiftKey ? 10 : 1;
        const dx = e.key === "ArrowRight" ? d : e.key === "ArrowLeft" ? -d : 0;
        const dy = e.key === "ArrowUp" ? d : e.key === "ArrowDown" ? -d : 0;
        keys.current.nudge(dx, dy);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const save = async () => {
    setBusy(true);
    try {
      const fonts = await editorFonts(marks);
      let out = base.current;
      const changed = Object.keys(values).length > 0;
      if (changed || (flatten && fields.length)) out = await fillFields(out, values, fonts, { flatten });
      if (changed) keepAnswers();
      // Redaction first: what is under the black boxes leaves the file before anything is drawn.
      const areas = new Map<number, Rect[]>();
      for (const m of marks) if (m.kind === "rect" && m.redact) areas.set(m.page, [...(areas.get(m.page) ?? []), spanRect(m.a, m.b)]);
      let pictured: number[] = [];
      if (areas.size) ({ bytes: out, pictured } = await redactPdf(out, areas, rasterizePage));
      out = await writeMarks(out, marks.filter((m) => !(m.kind === "rect" && m.redact)), fonts, { flatten, colorNames });
      const s = await saveOutput(out, suffixName(src.name, areas.size ? "redacted" : "edited"), folderOf(src.ref), "application/pdf");
      if (pictured.length) onToast(t.edRedactPictured(pictured.map((i) => i + 1)));
      setSaved(s);
      setCleanAt({ marks, values });
      setSaveAsk(false);
      drafts.remove(draftKey).catch(() => {});
    } catch (e) {
      onToast(t.convertErrors[asConvertError(e, "bad-input").code]);
    } finally {
      setBusy(false);
    }
  };

  // Every tool's icon and name. The bar shows the common ones; the rest are in its menus (see toolbar.ts).
  const TOOL_INFO: Record<Tool, [LucideIcon, string]> = {
    select: [MousePointer2, t.edSelect],
    retext: [TextCursorInput, t.edRetext],
    highlight: [Highlighter, t.edHighlight],
    underline: [Underline, t.edUnderline],
    strike: [Strikethrough, t.edStrike],
    replace: [ReplaceText, t.edReplaceTool],
    squiggly: [WavyUnderline, t.edSquiggly],
    caret: [InsertCaret, t.edCaret],
    ink: [Pencil, t.edPen],
    marker: [MarkerPen, t.edMarker],
    eraser: [Eraser, t.edEraser],
    rect: [Square, t.edRect],
    cloud: [Cloud, t.edCloud],
    ellipse: [Circle, t.edEllipse],
    polygon: [Pentagon, t.edPolygon],
    polyline: [Waypoints, t.edPolyline],
    line: [Minus, t.edLine],
    arrow: [MoveUpRight, t.edArrow],
    measure: [Ruler, t.edMeasure],
    text: [Type, t.edText],
    note: [StickyNote, t.edNote],
    callout: [MessageSquareQuote, t.edCallout],
    date: [CalendarDays, t.edDate],
    link: [Link2, t.edLink],
    field: [RectangleEllipsis, t.edField],
    redact: [RedactBar, t.edRedact],
    check: [Check, t.edQuick.check],
    cross: [X, t.edQuick.cross],
    dot: [Dot, t.edQuick.dot],
  };
  const toolName = TOOL_INFO[tool][1];
  const toolButton = (k: Tool) => {
    const [Icon, label] = TOOL_INFO[k];
    return (
      <button key={k} className="icon-btn" aria-pressed={tool === k} onClick={() => pickTool(k)} title={toolTitle(label, k)} aria-label={label} aria-keyshortcuts={TOOL_KEYS[k]}>
        <Icon size={ICON.md} />
      </button>
    );
  };
  /** Opens a toolbar menu under its button (a sheet from the bottom on phones). */
  const openToolMenu = (id: SlotId | "sign" | "more", el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    const rtl = document.documentElement.dir === "rtl";
    setToolMenu({ id, at: window.innerWidth <= PHONE_MAX ? null : { x: rtl ? r.right : r.left, y: r.bottom + 6 } });
  };
  /** A folded button: the tool it stands for; a press on it while one of its tools is in hand opens its menu. */
  const slotButton = (slot: SlotId) => {
    const k = slotTool(slot, tool, slots);
    const [Icon, label] = TOOL_INFO[k];
    const open = toolMenu?.id === slot;
    return (
      <button
        key={slot}
        className="icon-btn ed-slot"
        aria-pressed={SLOTS[slot].includes(tool)}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => {
          const what = slotPress(slot, tool, slots);
          if (what === "menu") openToolMenu(slot, e.currentTarget);
          else pickTool(what);
        }}
        // Right click, a long press or Alt+Down opens the menu straight away.
        onContextMenu={(e) => {
          e.preventDefault();
          openToolMenu(slot, e.currentTarget);
        }}
        onKeyDown={(e) => {
          if (e.altKey && e.key === "ArrowDown") {
            e.preventDefault();
            openToolMenu(slot, e.currentTarget);
          }
        }}
        title={`${toolTitle(label, k)} · ${t.edMoreOfKind}`}
        aria-label={label}
        aria-keyshortcuts={TOOL_KEYS[k]}
      >
        <Icon size={ICON.md} />
      </button>
    );
  };
  /** The Sign and More buttons: menus only; they show the tool in hand when it is one of theirs. */
  const menuButton = (id: "sign" | "more", tools: Tool[], Own: LucideIcon, label: string) => {
    const mine = tools.includes(tool);
    const Icon = mine ? TOOL_INFO[tool][0] : Own;
    return (
      <button
        key={id}
        className="icon-btn ed-slot"
        aria-pressed={mine}
        aria-haspopup="menu"
        aria-expanded={toolMenu?.id === id}
        onClick={(e) => openToolMenu(id, e.currentTarget)}
        title={mine ? `${label}: ${TOOL_INFO[tool][1]}` : label}
        aria-label={label}
      >
        <Icon size={ICON.md} />
      </button>
    );
  };
  const closeToolMenu = useCallback(() => setToolMenu(null), []);
  const toolItem = (k: Tool, group: number): MoreItem => ({ label: TOOL_INFO[k][1], icon: TOOL_INFO[k][0], run: () => pickTool(k), group, keys: TOOL_KEYS[k], checked: tool === k });
  /** Opens the stamps by `el`: under it, or above it when it sits at the foot of the screen. */
  const openStamps = (el: Element) => {
    const r = el.getBoundingClientRect();
    const x = Math.max(8, Math.min(r.left, window.innerWidth - 200));
    setStampMenu(r.top > window.innerHeight / 2 ? { x, y: window.innerHeight - r.top + 6, up: true } : { x, y: r.bottom + 6 });
  };
  const menuItems = (id: SlotId | "sign" | "more"): MoreItem[] =>
    id === "sign"
      ? [
          { label: t.edSign, icon: Signature, run: () => setSigning("signature"), group: 0 },
          { label: t.edInitials, icon: Initials, run: () => setSigning("initials"), group: 0 },
          toolItem("date", 0),
          ...SIGN_TOOLS.filter((k) => k !== "date").map((k) => toolItem(k, 1)),
        ]
      : id === "more"
        ? [
            // A phone's single row has no room for these: they move here.
            ...(phone
              ? [
                  toolItem("retext", 2),
                  { label: t.edImage, icon: ImagePlus, run: () => fileInput.current?.click(), group: 2 },
                  { label: t.edStamp, icon: Stamp, run: () => openStamps(document.querySelector(".ed-strip") ?? document.body), group: 2 },
                ]
              : []),
            ...MORE_TOOLS.filter((k) => k !== "redact").map((k) => toolItem(k, 0)),
            { label: t.edAttach, icon: Paperclip, run: () => attachInput.current?.click(), group: 0 },
            toolItem("redact", 1),
          ]
        : // A slot: its common tools, then the rarer ones under a line.
          SLOTS[id].map((k) => toolItem(k, id === "markup" ? (["caret", "squiggly"].includes(k) ? 1 : 0) : id === "shape" ? (["cloud", "polygon", "polyline", "measure"].includes(k) ? 1 : 0) : 0));
  // Controls follow what they would change: the tool in hand, or the selected mark.
  const showColors = (tool !== "select" && tool !== "retext" && tool !== "redact" && tool !== "link" && tool !== "field") || !!selColor || groupMarks.some((m) => "color" in m);
  const showStroke = sel ? SIZED.includes(sel.kind) && !redactSel : SIZED.includes(tool);
  const showSize = sel ? sel.kind === "text" : tool === "text" || tool === "date";
  const curColor = selColor ?? color;
  // A highlighter stroke is wider than its button's size (see `markerWidth`).
  const curStroke = !sel
    ? stroke
    : isMarker(sel) && "width" in sel
      ? (STROKES.find((s) => markerWidth(s) === sel.width) ?? sel.width)
      : MARKUPS.includes(sel.kind)
        ? ((sel as { weight?: number }).weight ?? MID_WEIGHT)
        : "width" in sel && sel.kind !== "text"
          ? sel.width
          : stroke;
  const curSize = sel?.kind === "text" ? sel.size : textSize;
  const lookKind = redactSel ? null : sel ? sel.kind : tool === "marker" || tool === "eraser" || tool === "select" || tool === "redact" || tool === "caret" || tool === "link" || tool === "field" ? null : tool === "cloud" ? "rect" : (tool as Mark["kind"]);
  const showFill = !!lookKind && FILLED.includes(lookKind);
  const showLook = !!lookKind && STROKED.includes(lookKind) && !isMarker(sel);
  const showAlign = sel ? sel.kind === "text" : tool === "text" || tool === "date";
  const curFill = sel && (sel.kind === "rect" || sel.kind === "ellipse") ? (sel.fill ?? 0) : fill;
  const curDash = sel && "dash" in sel ? !!sel.dash : sel ? false : dash;
  const curOpacity = sel && STROKED.includes(sel.kind) ? ((sel as { opacity?: number }).opacity ?? 1) : opacity;
  const curAlign: Align = sel?.kind === "text" ? sel.align : align;
  const rtl = document.documentElement.dir === "rtl";
  // Alignment is offered by side (right, centre, left, justify) and stored relative to the box's
  // direction (start/end), so a box keeps its side when its words change.
  const boxRtl = sel?.kind === "text" ? (sel.dir ? sel.dir === "rtl" : sel.text.trim() ? paragraphRtl(sel.text) : rtl) : textDir ? textDir === "rtl" : rtl;
  const side = curAlign === "start" ? (boxRtl ? "right" : "left") : curAlign === "end" ? (boxRtl ? "left" : "right") : curAlign;
  const bySide = (s: "right" | "left"): Align => ((s === "right") === boxRtl ? "start" : "end");
  const chooseDir = (d: "rtl" | "ltr") => {
    // The text stays on the side it was on: start and end swap with the direction.
    const keep: Align | undefined = curAlign === "start" || curAlign === "end" ? (((d === "rtl") === boxRtl) ? curAlign : curAlign === "start" ? "end" : "start") : undefined;
    setTextDir(d);
    if (keep) setAlign(keep);
    if (sel?.kind === "text") dispatch({ type: "update", id: sel.id, patch: { dir: d, ...(keep ? { align: keep } : {}) } as Partial<Mark> });
  };

  // Opened from the reader: start on the page it was showing (once the pages are laid out).
  const startedAt = useRef(false);
  useEffect(() => {
    const page = src.start?.page ?? 0;
    if (!doc || startedAt.current || page <= 0) return;
    startedAt.current = true;
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const el = scroller.current;
        const pageEl = el?.querySelectorAll<HTMLElement>(".ed-page")[page];
        if (el && pageEl) el.scrollTop += pageEl.getBoundingClientRect().top - el.getBoundingClientRect().top - GAP;
      }),
    );
  }, [doc, src.start]);

  const scrollToPage = (page: number) => {
    const el = scroller.current;
    if (!el) return;
    let y = 0;
    for (let k = 0; k < page; k++) y += sizes[k].h * scale + GAP;
    el.scrollTo({ top: y, behavior: "smooth" });
  };

  const addStamp = async (k: (typeof STAMPS)[number]) => {
    setStampMenu(null);
    try {
      await place(await renderStamp(t.edStamps[k], todayLabel(), STAMP_COLORS[k]), [220, 90]);
    } catch {
      onToast(t.convertErrors["bad-input"]);
    }
  };
  const byPage = useMemo(() => {
    const m = new Map<number, Mark[]>();
    for (const k of marks) m.set(k.page, [...(m.get(k.page) ?? []), k]);
    return m;
  }, [marks]);
  const noMarks: Mark[] = useMemo(() => [], []);
  // What each field shows on the page: the typed answer, or the value it already has.
  const answers = useMemo(() => {
    const m = new Map<number, { name: string; rect: Field["rect"]; text: string }[]>();
    for (const f of fields) {
      // A radio group's options sit in different places; its answer is shown in the panel only.
      if (f.kind === "radio") continue;
      const v = f.name in values ? values[f.name] : f.value;
      const text = f.kind === "check" ? (v ? "✓" : "") : Array.isArray(v) ? v.join(", ") : String(v ?? "");
      m.set(f.page, [...(m.get(f.page) ?? []), { name: f.name, rect: f.rect, text: f.name in values ? text : "" }]);
    }
    return m;
  }, [fields, values]);
  // The panel focuses this field once it has rendered (on a phone it mounts only now).
  const [focusField, setFocusField] = useState<{ name: string } | null>(null);
  const openField = useCallback((name: string) => {
    setFormsOpen(true);
    setFocusField({ name });
  }, []);
  // The selection bar is a new element every render: hand it only to the page it sits on.
  const selPage = groupMarks[0]?.page ?? sel?.page ?? -1;

  const selBar = groupMarks.length ? (
    <div className="ed-group">
      <span className="ed-count">{t.edSelected(groupMarks.length)}</span>
      <button className="icon-btn" onClick={duplicateGroup} title={t.edDuplicate} aria-label={t.edDuplicate}>
        <Copy size={ICON.md} />
      </button>
      <button className="icon-btn danger" onClick={remove} title={t.edDelete} aria-label={t.edDelete}>
        <Trash2 size={ICON.md} />
      </button>
    </div>
  ) : sel ? (
  <div className="ed-group">
    {(sel.kind === "text" || sel.kind === "note") && (
      <button className="icon-btn" onClick={editSelected} title={t.edEditText} aria-label={t.edEditText}>
        <PencilLine size={ICON.md} />
      </button>
    )}
    {isMarkup(sel) && (
      <button className="icon-btn" onClick={editSelected} title={sel.kind === "strike" && sel.replace !== undefined ? t.edReplaceTool : t.edComment} aria-label={sel.kind === "strike" && sel.replace !== undefined ? t.edReplaceTool : t.edComment}>
        {sel.kind === "strike" && sel.replace !== undefined ? <ReplaceText size={ICON.md} /> : <MessageSquarePlus size={ICON.md} />}
      </button>
    )}
    <button className="icon-btn" onClick={() => duplicate(sel)} title={t.edDuplicate} aria-label={t.edDuplicate}>
      <Copy size={ICON.md} />
    </button>
    <button className="icon-btn" onClick={() => dispatch({ type: "reorder", id: sel.id, to: "front" })} title={t.edFront} aria-label={t.edFront}>
      <BringToFront size={ICON.md} />
    </button>
    <button className="icon-btn" onClick={() => dispatch({ type: "reorder", id: sel.id, to: "back" })} title={t.edBack} aria-label={t.edBack}>
      <SendToBack size={ICON.md} />
    </button>
    {marks.some((m) => m.page === sel.page && m.id !== sel.id) && (
      <button className="icon-btn" onClick={() => selectPage(sel.page)} title={t.edSelectPage} aria-label={t.edSelectPage}>
        <BoxSelect size={ICON.md} />
      </button>
    )}
    <button className="icon-btn danger" onClick={remove} title={t.edDelete} aria-label={t.edDelete}>
      <Trash2 size={ICON.md} />
    </button>
  </div>
  ) : null;

  return (
    <div className="editor">
      <header className="reader-bar ed-bar">
        <button className="icon-btn" onClick={leave} title={t.close} aria-label={t.close}>
          <X size={ICON.md} />
        </button>
        <div className="ed-title">
          <FileName name={src.name} />
        </div>
        <div className="ed-bar-end">
          <button className="icon-btn" onClick={() => setZoom((z) => clampZoom(z / 1.25))} disabled={zoom <= ZOOM_MIN} title={t.zoomOut} aria-label={t.zoomOut}>
            <ZoomOut size={ICON.md} />
          </button>
          {/* The real size of the pages; a click goes back to the width of the window. */}
          <button className="zoom-value desk-only" onClick={() => setZoom(1)} disabled={zoom === 1} title={t.fitWidth} aria-label={`${t.fitWidth} (${Math.round(scale * 100)}%)`}>
            {Math.round(scale * 100)}%
          </button>
          <button className="icon-btn" onClick={() => setZoom((z) => clampZoom(z * 1.25))} disabled={zoom >= ZOOM_MAX} title={t.zoomIn} aria-label={t.zoomIn}>
            <ZoomIn size={ICON.md} />
          </button>
          <button className="icon-btn" onClick={() => dispatch({ type: "undo" })} disabled={!hist.past.length} title={t.edUndo} aria-label={t.edUndo}>
            <Undo2 size={ICON.md} className="flip-rtl" />
          </button>
          <button className="icon-btn" onClick={() => dispatch({ type: "redo" })} disabled={!hist.future.length} title={t.edRedo} aria-label={t.edRedo}>
            <Redo2 size={ICON.md} className="flip-rtl" />
          </button>
          <button
            className="icon-btn"
            aria-pressed={marksOpen}
            onClick={() => {
              setFormsOpen(false);
              setMarksOpen(!marksOpen);
            }}
            title={t.edMarks}
            aria-label={t.edMarks}
          >
            <MessagesSquare size={ICON.md} />
          </button>
          {fields.length > 0 && (
            <button
              className="icon-btn"
              aria-pressed={formsOpen}
              onClick={() => {
                setMarksOpen(false);
                setFormsOpen(!formsOpen);
              }}
              title={t.edForms}
              aria-label={t.edForms}
            >
              <ClipboardList size={ICON.md} />
            </button>
          )}
          <button
            className="btn btn-primary btn-sm ed-save-btn"
            onClick={() => setSaveAsk(true)}
            disabled={!dirty || busy}
            // A disabled Save says why, rather than nothing.
            title={busy ? t.preparing : !dirty ? t.edNothingToSave : `${isMac() ? "⌘" : "Ctrl+"}S`}
            aria-keyshortcuts={isMac() ? "Meta+S" : "Control+S"}
            aria-label={t.edSave}
          >
            <span className="ed-save-long">{t.edSave}</span>
            <span className="ed-save-short">{t.edSaveShort}</span>
          </button>
        </div>
      </header>

      {draft && (
        <div className="ed-draft" role="status">
          <span>{t.edDraftFound}</span>
          <button className="btn btn-ghost btn-sm" onClick={dropDraft}>
            {t.edDraftDiscard}
          </button>
          <button className="btn btn-primary btn-sm" onClick={restoreDraft}>
            {t.edDraftRestore}
          </button>
        </div>
      )}

      {/* Phones show the tools as bare icons: the chosen one is named above the strip. */}
      <p className="ed-tool-now" aria-live="polite">
        {toolName}
      </p>
      <div className="ed-strip" role="toolbar" aria-label={t.edTools} onKeyDown={onRovingKey} onFocusCapture={onRovingFocus}>
        {/* The common tools in sight, by job: select · mark and comment · draw · sign and insert · the rest.
            Folded buttons (a corner mark) hold several tools and remember the last one used. */}
        <div className="ed-group">
          {toolButton("select")}
          {!phone && toolButton("retext")}
        </div>
        <span className="ed-sep" />
        <div className="ed-group">
          {slotButton("markup")}
          {toolButton("text")}
          {toolButton("note")}
        </div>
        <span className="ed-sep" />
        <div className="ed-group">
          {slotButton("pen")}
          {toolButton("eraser")}
          {slotButton("shape")}
        </div>
        <span className="ed-sep" />
        <div className="ed-group">
          {menuButton("sign", SIGN_TOOLS, Signature, t.edSignMenu)}
          {!phone && (
            <>
              <button className="icon-btn" onClick={() => fileInput.current?.click()} title={t.edImage} aria-label={t.edImage}>
                <ImagePlus size={ICON.md} />
              </button>
              <button
                className="icon-btn"
                aria-haspopup="menu"
                aria-expanded={!!stampMenu}
                onClick={(e) => (stampMenu ? setStampMenu(null) : openStamps(e.currentTarget))}
                title={t.edStamp}
                aria-label={t.edStamp}
              >
                <Stamp size={ICON.md} />
              </button>
            </>
          )}
          {menuButton("more", phone ? [...MORE_TOOLS, "retext"] : MORE_TOOLS, Ellipsis, t.edMoreTools)}
        </div>
        {/* The chosen tool's settings: in the same row on wider screens, a row of their own above the tools on phones. */}
        <div className="ed-opts">
        {showColors && (
          <>
            <span className="ed-sep" />
            <div className="ed-group" role="radiogroup" aria-label={t.edColor} onKeyDown={onRovingKey} onFocusCapture={onRovingFocus}>
              {Object.entries(COLORS).map(([name, c]) => (
                <button
                  key={name}
                  role="radio"
                  aria-checked={sameColor(curColor, c)}
                  className="ed-swatch"
                  style={{ background: css(c) }}
                  onClick={() => chooseColor(c)}
                  // A colour with a meaning says it: "Yellow · Dialogue".
                  aria-label={[t.edColors[name as keyof typeof t.edColors], colorNames[hexOf(c)]].filter(Boolean).join(" · ")}
                  title={[t.edColors[name as keyof typeof t.edColors], colorNames[hexOf(c)]].filter(Boolean).join(" · ")}
                />
              ))}
              <label className="ed-swatch custom" title={t.edCustomColor}>
                <input type="color" aria-label={t.edCustomColor} value={hexOf(curColor)} onChange={(e) => chooseColor(rgbOf(e.target.value))} />
              </label>
            </div>
          </>
        )}
        {showStroke && (
          <>
            <span className="ed-sep" />
            <div className="ed-group" role="radiogroup" aria-label={t.edStroke} onKeyDown={onRovingKey} onFocusCapture={onRovingFocus}>
              {STROKES.map((s) => (
                <button key={s} role="radio" aria-checked={curStroke === s} className="icon-btn ed-stroke" onClick={() => chooseStroke(s)} aria-label={`${t.edStroke} ${s}`}>
                  <span style={{ height: Math.max(2, s * 1.2), background: css(curColor) }} />
                </button>
              ))}
            </div>
          </>
        )}
        {tool === "eraser" && (
          <>
            <span className="ed-sep" />
            <div className="ed-group" role="radiogroup" aria-label={t.edEraser} onKeyDown={onRovingKey} onFocusCapture={onRovingFocus}>
              {([true, false] as const).map((part) => (
                <button
                  key={String(part)}
                  role="radio"
                  aria-checked={erasePart === part}
                  className="icon-btn ed-erase-mode"
                  onClick={() => {
                    setErasePart(part);
                    saveToolOpts("eraser", { part });
                  }}
                >
                  {part ? t.edErasePart : t.edEraseWhole}
                </button>
              ))}
            </div>
          </>
        )}
        {(showFill || showLook || showAlign) && (
          <>
            <span className="ed-sep" />
            <div className="ed-group">
              {showFill && (
                <button className="icon-btn" aria-pressed={curFill > 0} onClick={() => chooseLook({ fill: next(FILLS, curFill) })} title={t.edFill(curFill)} aria-label={t.edFill(curFill)}>
                  <PaintBucket size={ICON.md} style={{ opacity: curFill ? 1 : 0.55 }} />
                </button>
              )}
              {showLook && (
                <>
                  <button className="icon-btn ed-dash" aria-pressed={curDash} onClick={() => chooseLook({ dash: !curDash })} title={t.edDash} aria-label={t.edDash}>
                    <span />
                  </button>
                  <button
                    className="icon-btn ed-look"
                    onClick={() => chooseLook({ opacity: next(OPACITIES, curOpacity) })}
                    title={t.edOpacity(Math.round(curOpacity * 100))}
                    aria-label={t.edOpacity(Math.round(curOpacity * 100))}
                  >
                    {Math.round(curOpacity * 100)}%
                  </button>
                </>
              )}
              {showAlign && (
                <>
                  <button
                    className="icon-btn"
                    onClick={() => chooseDir(boxRtl ? "ltr" : "rtl")}
                    title={t.edDir[boxRtl ? "rtl" : "ltr"]}
                    aria-label={t.edDir[boxRtl ? "rtl" : "ltr"]}
                  >
                    {boxRtl ? <PilcrowLeft size={ICON.md} /> : <PilcrowRight size={ICON.md} />}
                  </button>
                  {/* In screen order, whatever the UI's direction: left is on the left. */}
                  <span className="ed-aligns" role="group" aria-label={t.edAlign.start} dir="ltr">
                    {(
                      [
                        ["left", AlignLeft, t.edAlignLeft],
                        ["center", AlignCenter, t.edAlign.center],
                        ["right", AlignRight, t.edAlignRight],
                        ["justify", AlignJustify, t.edJustifyHint],
                      ] as const
                    ).map(([s, Icon, label]) => (
                      <button
                        key={s}
                        className="icon-btn"
                        aria-pressed={side === s}
                        onClick={() => chooseLook({ align: s === "left" || s === "right" ? bySide(s) : s })}
                        title={label}
                        aria-label={label}
                      >
                        <Icon size={ICON.md} />
                      </button>
                    ))}
                  </span>
                </>
              )}
            </div>
          </>
        )}
        {showSize && (
          <>
            <span className="ed-sep" />
            <div className="ed-group" role="radiogroup" aria-label={t.edTextSize} onKeyDown={onRovingKey} onFocusCapture={onRovingFocus}>
              {SIZES.map((s) => (
                <button key={s} role="radio" aria-checked={curSize === s} className="icon-btn ed-size" onClick={() => chooseSize(s)} aria-label={`${t.edTextSize} ${s}`}>
                  <span style={{ fontSize: 9 + SIZES.indexOf(s) * 3 }}>{t.edAa}</span>
                </button>
              ))}
            </div>
          </>
        )}
        </div>
      </div>

      {saved && (
        <div className="ed-saved">
          <Results saved={[saved]} />
        </div>
      )}
      <div className="ed-body">
        {(TEXT_TOOLS.includes(tool) || tool === "retext" || tool === "redact" || tool === "link" || tool === "field" || tool === "callout" || tool === "measure" || tool === "polygon" || tool === "polyline" || FILL_TOOLS.includes(tool)) && (
          <div key={tool} className={((tool === "redact" || tool === "retext") && doc) || tool === "measure" ? "ed-hint has-find" : "ed-hint"} role="status">
            {tool === "retext" ? t.edRetextHint : tool === "redact" ? t.edRedactHint : tool === "link" ? t.edLinkToolHint : tool === "field" ? t.edFieldHint : tool === "callout" ? t.edCalloutHint : tool === "measure" ? (measureKind === "distance" ? t.edMeasureHint : t.edPolyHint) : tool === "polygon" || tool === "polyline" ? t.edPolyHint : FILL_TOOLS.includes(tool) ? t.edQuickHint : tool === "replace" ? t.edReplaceHint : t.edTextHint}
            {tool === "redact" && doc && (
              <form
                className="ed-find"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const layouts = await allLayouts();
                  const found = redactionsFor(layouts, findQ);
                  if (found.length) dispatch({ type: "addMany", marks: found });
                  onToast(found.length ? t.edFoundRedact(found.length) : t.edFoundNone);
                }}
              >
                <input className="text-input" dir="auto" value={findQ} onChange={(e) => setFindQ(e.target.value)} placeholder={t.edFindRedact} aria-label={t.edFindRedact} />
                <button className="btn btn-sm" disabled={!findQ.trim()}>
                  {t.edFindMark}
                </button>
              </form>
            )}
            {tool === "retext" && doc && (
              <form
                className="ed-find ed-replace"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (replacing) return;
                  setReplacing(true);
                  try {
                    const layouts = await allLayouts();
                    const r = await replaceAll(layouts, marks, findQ.trim(), replQ, { matchCase: false, wholeWord }, {
                      page: async (i) => {
                        const pg = await doc.getPage(i + 1);
                        const look = await pageColours(pg);
                        return { fontName: (b) => fontNameIn(pg, b), colours: look.at, done: look.done };
                      },
                      fitted: fittedSize,
                    });
                    if (r.count) dispatch({ type: "updateMany", patches: r.update, marks: r.add });
                    onToast(r.count ? t.edReplaced(r.count) : t.edFoundNone);
                  } catch (err) {
                    console.error(err);
                    onToast(t.actionFailed);
                  } finally {
                    setReplacing(false);
                  }
                }}
              >
                <input className="text-input" dir="auto" value={findQ} onChange={(e) => setFindQ(e.target.value)} placeholder={t.edFindWhat} aria-label={t.edFindWhat} />
                <input className="text-input" dir="auto" value={replQ} onChange={(e) => setReplQ(e.target.value)} placeholder={t.edReplaceWith} aria-label={t.edReplaceWith} />
                <label className="ed-whole">
                  <input type="checkbox" checked={wholeWord} onChange={(e) => setWholeWord(e.target.checked)} />
                  {t.searchWholeWord}
                </label>
                <button className="btn btn-sm" disabled={!findQ.trim() || replacing}>
                  {replacing ? t.working : t.edReplaceAll}
                </button>
              </form>
            )}
            {tool === "measure" && (
              <div className="segmented ed-units" role="group" aria-label={t.edMeasureWhat}>
                {(["distance", "perimeter", "area"] as const).map((k) => (
                  <button key={k} type="button" aria-pressed={measureKind === k} onClick={() => setMeasureKind(k)}>
                    {t.edMeasureKinds[k]}
                  </button>
                ))}
              </div>
            )}
            {tool === "measure" && (
              <div className="segmented ed-units" role="group" aria-label={t.edMeasureUnit}>
                {(["cm", "mm", "in"] as const).map((u) => (
                  <button key={u} type="button" aria-pressed={unit === u} onClick={() => setUnit(u)}>
                    {t.edUnits[u]}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        <div ref={scroller} className={`ed-pages${tool === "select" || tool === "retext" ? "" : " drawing"}`}>
          <div ref={stack} className="ed-stack">
          {doc &&
            sizes.map((s, i) => (
              <EditorPage
                unit={unit}
                measureKind={measureKind}
                onSaveFile={(name, bytes) =>
                  saveOutput(bytes, name, folderOf(src.ref), "application/octet-stream").then(
                    (s) => onToast(t.savedAs(s.name)),
                    (e) => {
                    console.error(e);
                    onToast(t.saveFailed);
                  },
                  )
                }
                key={i}
                doc={doc}
                index={i}
                size={s}
                scale={scale}
                marks={byPage.get(i) ?? noMarks}
                tool={tool}
                color={color}
                stroke={stroke}
                textSize={textSize}
                selected={selected}
                group={group}
                onGroup={setGroup}
                onMoveMany={moveMany}
                editing={editing}
                layout={layout}
                onAdd={addMark}
                onAddMany={addMarks}
                onUpdate={updateMark}
                onRemove={removeMark}
                onRemoveMany={removeMarks}
                onErase={eraseMarks}
                erasePart={erasePart}
                onSize={pageSize}
                onSelect={select}
                selBar={i === selPage ? selBar : undefined}
                onEdit={setEditing}
                answers={answers.get(i)}
                onField={openField}
              />
            ))}
          {!doc && (
            // A page-shaped placeholder while the document is prepared, not a line of text.
            <div className="ed-loading reader-loading" role="status" aria-label={t.preparing}>
              <div className="page-skeleton" />
            </div>
          )}
          </div>
        </div>
        {marksOpen && (
          <MarksPanel
            marks={marks}
            selected={selected}
            onPick={(m) => {
              scrollToPage(m.page);
              select(m.id);
              if (isPhone()) setMarksOpen(false);
            }}
            onDelete={(id) => {
              dispatch({ type: "remove", id });
              if (id === selected) setSelected(null);
            }}
            onClose={() => setMarksOpen(false)}
            onDeleteMany={(ids) => {
              dispatch({ type: "removeMany", ids });
              if (selected && ids.includes(selected)) setSelected(null);
              setGroupIds([]);
              onToast(t.edMarksDeleted(ids.length), () => dispatch({ type: "undo" }));
            }}
            onCopy={(text) => copyText(text).then(() => onToast(t.edMarksCopied), () => onToast(t.copyFailed))}
            colorNames={colorNames}
            onColorNames={(n) => {
              setColorNames(n);
              saveColorNames(n);
            }}
            onExport={(as) =>
              as !== "xfdf" ? exportComments(as) : saveOutput(new TextEncoder().encode(marksToXfdf(marks, src.name)), src.name.replace(/\.pdf$/i, "") + " (comments).xfdf", folderOf(src.ref), "application/vnd.adobe.xfdf").then(
                (s) => onToast(t.savedAs(s.name)),
                (e) => {
                    console.error(e);
                    onToast(t.saveFailed);
                  },
              )
            }
            onImport={(xml) => {
              const got = doc && xfdfToMarks(xml, doc.numPages);
              if (!got || !got.marks.length) return onToast(t.edMarksImportBad);
              dispatch({ type: "addMany", marks: got.marks });
              onToast(t.edMarksImported(got.marks.length, got.skipped));
            }}
            onSummary={() => doc && summarize(doc)}
          />
        )}
        {formsOpen && fields.length > 0 && (
          <FormsPanel
            fields={fields}
            values={values}
            focus={focusField}
            onChange={(name, v) => setValues((old) => ({ ...old, [name]: v }))}
            onClearAll={() => {
              const before = values;
              setValues((old) => ({ ...old, ...clearedValues(fields) }));
              onToast(t.edFormsCleared, () => setValues(before));
            }}
            onPage={(page) => {
              const el = scroller.current;
              if (!el) return;
              let y = 0;
              for (let k = 0; k < page; k++) y += sizes[k].h * scale + GAP;
              el.scrollTo({ top: y, behavior: "smooth" });
              if (isPhone()) setFormsOpen(false);
            }}
            onClose={() => {
              keepAnswers();
              setFormsOpen(false);
            }}
            memory={memory}
            onQuickFill={() => {
              const got = quickFill(memory, fields, values);
              setValues((old) => ({ ...old, ...got }));
              onToast(t.edFormsFilled(Object.keys(got).length));
            }}
            onForget={() => {
              setMemory({});
              appKV().set(MEMORY_KEY, {}).catch(() => {});
              onToast(t.edFormsForgot);
            }}
            onExport={() =>
              saveOutput(new TextEncoder().encode(toXfdf(fields, values, src.name)), src.name.replace(/\.pdf$/i, "") + ".xfdf", folderOf(src.ref), "application/vnd.adobe.xfdf").then(
                (s) => onToast(t.savedAs(s.name)),
                (e) => {
                    console.error(e);
                    onToast(t.saveFailed);
                  },
              )
            }
            onImport={(xml) => {
              const got = fromXfdf(xml, fields);
              if (!got) return onToast(t.edFormsImportBad);
              setValues((old) => ({ ...old, ...got }));
              onToast(t.edFormsImported(Object.keys(got).length));
            }}
          />
        )}
      </div>

      <input
        ref={attachInput}
        type="file"
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file || !doc) return;
          if (file.size > 50 * 1024 * 1024) return onToast(t.edAttachTooBig);
          const bytes = new Uint8Array(await file.arrayBuffer());
          // A paperclip in the middle of the page in view, ready to be moved where it belongs.
          const i = currentPage();
          const page = await doc.getPage(i + 1);
          const vp = page.getViewport({ scale: 1 });
          const at = vp.convertToPdfPoint(vp.width / 2 - 10, vp.height / 2 - 10) as [number, number];
          const id = newId();
          dispatch({ type: "add", mark: { id, page: i, kind: "note", at, text: "", color: [0.93, 0.93, 0.95], file: { name: file.name, bytes } } });
          setTool("select");
          setSelected(id);
        }}
      />
      <input
        ref={fileInput}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/bmp"
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          try {
            await place(await readImage(file), [260, 260]);
          } catch {
            onToast(t.convertErrors["bad-input"]);
          }
        }}
      />

      {toolMenu && <MoreMenu items={menuItems(toolMenu.id)} at={toolMenu.at} sheet={!toolMenu.at} label={toolMenu.id === "sign" ? t.edSignMenu : toolMenu.id === "more" ? t.edMoreTools : TOOL_INFO[slotTool(toolMenu.id, tool, slots)][1]} onClose={closeToolMenu} />}
      <Presence show={!!stampMenu}>
      {stampMenu && (
        <>
          <div className="ed-menu-scrim" onClick={() => setStampMenu(null)} />
          <div className="ed-stamp-menu" role="menu" aria-label={t.edStamp} style={stampMenu.up ? { left: stampMenu.x, bottom: stampMenu.y } : { left: stampMenu.x, top: stampMenu.y }}>
            {STAMPS.map((k) => (
              <button key={k} role="menuitem" style={{ color: STAMP_COLORS[k] }} onClick={() => addStamp(k)}>
                {t.edStamps[k]}
              </button>
            ))}
          </div>
        </>
      )}
      </Presence>

      <Presence show={!!signing} modal>
      {signing && (
        <SignaturePad
          kind={signing}
          onCancel={() => setSigning(false)}
          onUse={(s: Sig) => {
            setSigning(false);
            place({ ...s, fmt: "png", w: s.w / 2, h: s.h / 2 }, signing === "initials" ? [64, 32] : [180, 70]);
          }}
        />
      )}
      </Presence>

      <Presence show={!!fieldMark} modal>
      {fieldMark && (
        <FieldDialog
          value={fieldMark.field!}
          onDone={(field) => {
            dispatch({ type: "update", id: fieldMark.id, patch: { field } as Partial<Mark> });
            setEditing(null);
          }}
          onRemove={() => {
            setEditing(null);
            dispatch({ type: "remove", id: fieldMark.id });
          }}
          onCancel={() => {
            setEditing(null);
            // A new field that was never named goes away.
            if (!fieldMark.field!.name) dispatch({ type: "remove", id: fieldMark.id });
          }}
        />
      )}
      </Presence>

      <Presence show={!!linkMark} modal>
      {linkMark && (
        <LinkDialog
          value={linkMark.link!}
          pages={doc?.numPages ?? 1}
          onDone={(link) => {
            dispatch({ type: "update", id: linkMark.id, patch: { link } as Partial<Mark> });
            setEditing(null);
          }}
          onRemove={() => {
            setEditing(null);
            dispatch({ type: "remove", id: linkMark.id });
          }}
          onCancel={() => {
            setEditing(null);
            // A new link that was never given a target goes away.
            if (!linkText(linkMark.link!)) dispatch({ type: "remove", id: linkMark.id });
          }}
        />
      )}
      </Presence>

      <Presence show={keysHelp} modal>
        <ShortcutsDialog
          sections={editorShortcuts(t, toolKeyRows(Object.fromEntries(Object.entries(TOOL_INFO).map(([k, [, label]]) => [k, label]))))}
          onClose={() => setKeysHelp(false)}
        />
      </Presence>

      <Presence show={saveAsk} modal>
      {saveAsk && (
        <>
          <div className="scrim" onClick={() => !busy && setSaveAsk(false)} />
          <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="save-title" aria-describedby="save-sub" onKeyDown={(e) => e.key === "Escape" && !busy && setSaveAsk(false)}>
            <h2 id="save-title">{t.edSaveTitle}</h2>
            <p dir="auto" id="save-sub">{t.edSaveSub(suffixName(src.name, "edited"))}</p>
            <label className="check">
              <input type="checkbox" checked={flatten} onChange={(e) => setFlatten(e.target.checked)} />
              <span>{t.edFlatten}</span>
            </label>
            <p className="ed-muted">{t.edFlattenSub}</p>
            {busy && <p className="dialog-status">{t.preparing}</p>}
            <div className="dialog-actions">
              <button className="btn btn-ghost" onClick={() => setSaveAsk(false)} disabled={busy}>
                {t.cancel}
              </button>
              <button className="btn btn-primary" onClick={save} disabled={busy} aria-busy={busy}>
                {t.edSave}
              </button>
            </div>
          </div>
        </>
      )}
      </Presence>

      <Presence show={leaveAsk} modal>
      {leaveAsk && (
        <>
          <div className="scrim" onClick={keepEditing} />
          <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="leave-title" aria-describedby="leave-sub" onKeyDown={(e) => e.key === "Escape" && keepEditing()}>
            <div className="dialog-icon warn" aria-hidden>
              <TriangleAlert size={ICON.lg} />
            </div>
            <h2 id="leave-title">{t.edLeaveTitle}</h2>
            <p id="leave-sub">{t.edLeaveSub}</p>
            <div className="dialog-actions">
              <button
                className="btn btn-ghost danger"
                onClick={() => {
                  drafts.remove(draftKey).catch(() => {});
                  const go = pendingGo.current;
                  pendingGo.current = null;
                  (go ?? onClose)();
                }}
              >
                {t.edLeave}
              </button>
              <button className="btn btn-primary" onClick={keepEditing}>
                {t.edKeep}
              </button>
            </div>
          </div>
        </>
      )}
      </Presence>
    </div>
  );
}
