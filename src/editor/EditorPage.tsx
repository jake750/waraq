import { detectRtl } from "../text/arabic";
import { onRovingFocus, onRovingKey } from "../ui/roving";
import { Fragment, memo, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { todayLabel } from "./date";
import type { PDFDocumentProxy, PDFPageProxy, PageViewport } from "pdfjs-dist";
import PageView from "../reader/PageView";
import Presence, { EXIT_MS } from "../ui/Presence";
import { watchNear } from "../pdf/useNear";
import { useT } from "../i18n";
import type { PageLayout } from "../text/search";
import { MID_WEIGHT, TEXT_LH, css, highlightBand, isMarkup, replaceCaretAt, type Markup, markupLine, newId, measureLabel, polyLabel, type MeasureKind, type Mark, type NoteStatus, type Unit, type Pt, type Rect, type Reply, type Rgb } from "./marks";
import { Paperclip, SendHorizontal, X } from "lucide-react";
import { ICON } from "../shell/icons";
import { caretPts, cloudCurves, cloudSize, squiggle } from "./shapes";
import { palmIgnores } from "./palm";
import { faceOf, inkAndPaper, paragraphAt, paragraphsOf, roomFor, type Paragraph } from "./paragraphs";
import { FONT_UI, NASKH, fittedSize, fontNameIn } from "./retext";
import { paragraphRtl } from "./bidi";
import "@fontsource/noto-naskh-arabic/400.css";
import "@fontsource/noto-naskh-arabic/700.css";
import { constrainAngle, erases, fillMark, hasText, layersOf, type FillKind, marksIn, overlaps, markBounds, moveMark, resizeTextBox, scalePaths, snapBox, squareCorner, selectText, simplify, spanRect, svgStroke, liveStroke } from "./geometry";
import { cutInk, livePress, polygonsPath, pressPolygons, shapeOf, simplifyPress, varies, type Shape } from "./pen";
import { haptic } from "../ui/haptic";
import { reducedMotion } from "../ui/motion";
import { perFrame } from "../ui/pace";

export type Tool = "select" | "retext" | "highlight" | "underline" | "strike" | "replace" | "squiggly" | "caret" | "cloud" | "ink" | "marker" | "eraser" | "rect" | "ellipse" | "line" | "arrow" | "text" | "note" | "date" | "redact" | "link" | "callout" | "measure" | "field" | "polygon" | "polyline" | FillKind;
/** Tools that put a tick, cross or dot where the page is tapped, again on every tap. */
export const FILL_TOOLS: Tool[] = ["check", "cross", "dot"];
/** Tools that mark words of the page; "replace" strikes them out and asks for the new words. */
export const TEXT_TOOLS: Tool[] = ["highlight", "underline", "strike", "replace", "squiggly"];
const SHAPES: Tool[] = ["rect", "cloud", "ellipse", "line", "arrow", "redact", "link", "callout", "measure", "field"];
/** A new link area: a thin dashed blue box (seen only in the editor), its target asked for next. */
const LINK_LOOK = { kind: "rect", color: [0.12, 0.4, 0.85], width: 1, dash: true } as const;
/** A new form field: a dashed violet box with its name, its kind and name asked for next. */
const FIELD_LOOK = { kind: "rect", color: [0.45, 0.3, 0.8], width: 1, dash: true } as const;
/** Link areas and new fields open their dialog when tapped again. */
const isLink = (m: Mark) => m.kind === "rect" && (!!m.link || !!m.field);
/** A redaction box: solid black, no outline. */
const REDACT = { kind: "rect", color: [0, 0, 0], width: 0, fill: 1, redact: true } as const;
/** Tools that write over marks (a pen stroke or highlight across one); every other tool picks a mark up when pressed on it. */
const PASS_THROUGH: Tool[] = ["ink", "marker", "eraser", ...TEXT_TOOLS];
const FREEHAND: Tool[] = ["ink", "marker"];
/** The highlighter pen: a wide, see-through ink stroke. */
export const MARKER_OPACITY = 0.4;
export const markerWidth = (stroke: number) => Math.max(8, stroke * 4);

type Props = {
  doc: PDFDocumentProxy;
  index: number;
  /** Page size at scale 1 (rotation applied); a guess until the page has loaded. */
  size: { w: number; h: number };
  /** The page's real size at scale 1, and its turn (/Rotate, degrees), reported once it has loaded. */
  onSize: (index: number, w: number, h: number, rotate: number) => void;
  scale: number;
  marks: Mark[];
  tool: Tool;
  color: Rgb;
  stroke: number;
  /** The eraser cuts strokes where it passes, instead of taking them off whole. */
  erasePart?: boolean;
  textSize: number;
  /** Saves a file attached to a note. */
  onSaveFile?(name: string, bytes: Uint8Array): void;
  /** The measure tool's unit, and what it measures (a distance, the length along a polyline, an area). */
  unit: Unit;
  measureKind?: MeasureKind;
  selected: string | null;
  editing: string | null;
  layout(index: number): Promise<PageLayout>;
  onAdd(m: Mark): void;
  /** Several marks added as one step. */
  onAddMany(ms: Mark[]): void;
  onUpdate(id: string, patch: Partial<Mark>): void;
  onRemove(id: string): void;
  onRemoveMany(ids: string[]): void;
  /** The eraser let go: marks taken off and strokes cut, as one step. */
  onErase(ids: string[], cut: Mark[]): void;
  onSelect(id: string | null): void;
  /** Several marks selected together (all on this page); empty when one or none is. */
  group: string[];
  onGroup(ids: string[]): void;
  onMoveMany(ids: string[], dx: number, dy: number): void;
  onEdit(id: string | null): void;
  /** Form answers typed in the panel, shown over their fields until saved. */
  answers?: { name: string; rect: Rect; text: string }[];
  onField?(name: string): void;
  /** Actions for the selected mark, shown in a small bar next to it. */
  selBar?: React.ReactNode;
};

type Draft =
  | { kind: "sel"; rects: Rect[]; text: string }
  /** `pts` is the gesture's own (growing) list; `d` its path on screen. */
  | { kind: "ink"; pts: Pt[]; d: string; /** Follows the pen's pressure: `d` is an outline to fill. */ filled?: boolean }
  /** Held still at the end of a stroke: the straight shape it becomes. */
  | { kind: "snap"; shape: Shape }
  | { kind: "shape"; a: Pt; b: Pt }
  /** A selected group being dragged, by this much (page points). */
  | { kind: "group"; dx: number; dy: number }
  /** The selection rectangle being dragged on empty paper (mouse and pen). */
  | { kind: "marquee"; a: Pt; b: Pt }
  /** Marks the eraser has swept over, hidden until the pointer is let go. */
  | { kind: "erase"; ids: string[]; cut: Map<string, Mark> }
  /** A mark being moved or reshaped, as it will be when the pointer is let go. */
  | { kind: "live"; id: string; mark: Mark; gx?: number | null; gy?: number | null };

/** A handle on a selected mark: a corner of its box (0..3, see `corners`), an end of a line, or a text box's side. */
type Handle = { corner: number } | { end: "a" | "b" } | { side: -1 | 1 };

const corners = (r: Rect): Pt[] => [
  [r.x, r.y],
  [r.x + r.w, r.y],
  [r.x + r.w, r.y + r.h],
  [r.x, r.y + r.h],
];
const MIN_SIZE = 4;

/** `r` with corner `k` dragged to `at`, the opposite corner fixed; `keep` keeps the aspect (and never flips). */
function stretch(r: Rect, k: number, at: Pt, keep: boolean): Rect {
  const c = corners(r);
  const o = c[(k + 2) % 4];
  const sx = Math.sign(c[k][0] - o[0]) || 1;
  const sy = Math.sign(c[k][1] - o[1]) || 1;
  let dx = at[0] - o[0];
  let dy = at[1] - o[1];
  if (keep && r.w && r.h) {
    const s = Math.max(MIN_SIZE / Math.min(r.w, r.h), Math.max((dx * sx) / r.w, (dy * sy) / r.h));
    dx = sx * r.w * s;
    dy = sy * r.h * s;
  } else {
    if (Math.abs(dx) < MIN_SIZE) dx = (Math.sign(dx) || sx) * MIN_SIZE;
    if (Math.abs(dy) < MIN_SIZE) dy = (Math.sign(dy) || sy) * MIN_SIZE;
  }
  return spanRect(o, [o[0] + dx, o[1] + dy]);
}

const coarse = () => window.matchMedia?.("(pointer: coarse)").matches ?? false;

const baselines = new Map<string, number>();
/**
 * Where a line's baseline sits under its top in the browser, for a font, size and line height
 * (half the leading plus the ascent). Estimated until the font has loaded.
 */
function baselineIn(family: string, weight: number, px: number, lineH: number): number {
  const font = `${weight} ${px}px ${family}`;
  const key = `${font}|${lineH}`;
  const known = baselines.get(key);
  if (known !== undefined) return known;
  const ctx = document.createElement("canvas").getContext("2d");
  let a = px * 0.9;
  let d = px * 0.3;
  if (ctx) {
    ctx.font = font;
    const m = ctx.measureText("");
    if (m.fontBoundingBoxAscent) [a, d] = [m.fontBoundingBoxAscent, m.fontBoundingBoxDescent];
  }
  const v = (lineH - (a + d)) / 2 + a;
  if (document.fonts?.check(font)) baselines.set(key, v);
  return v;
}

/** One page in the editor: the rendered page with its marks drawn over it, and the pointer tools. */
export default memo(EditorPage);

/** The editor draws its own text marks: no pdf.js highlights (one array, so PageView stays memo'd). */
const NO_HIGHLIGHTS: never[] = [];

function EditorPage(p: Props) {
  const t = useT();
  const host = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState<PDFPageProxy | null>(null);
  const [visible, setVisible] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  // Motion: a mark added after the page first showed pops in (class "new" for its first 400 ms);
  // a mark that disappears is drawn once more as a ghost that shrinks away.
  const known = useRef<Set<string> | null>(null);
  const freshAt = useRef(new Map<string, number>());
  const renderAt = performance.now();
  if (!known.current) known.current = new Set(p.marks.map((m) => m.id));
  for (const m of p.marks)
    if (m.id !== "draft" && !known.current.has(m.id)) {
      known.current.add(m.id);
      freshAt.current.set(m.id, renderAt);
    }
  const [ghosts, setGhosts] = useState<Mark[]>([]);
  const lastDrawn = useRef<Map<string, Mark> | null>(null);
  /** `area`: a page without text (a scan): text tools mark the dragged rectangle instead. */
  const gesture = useRef<{
    start: Pt;
    screen: Pt;
    layout?: PageLayout;
    area?: boolean;
    /** Resolves once `layout`/`area` are known. */
    ready?: Promise<void>;
    last?: Pt;
    pts?: Pt[];
    /** The freehand stroke's path so far, extended a point at a time (see liveStroke). */
    stroke?: (pts: Pt[]) => string;
    /** A pen's pressure at each of `pts`, and the outline drawn from it. */
    press?: number[];
    pressed?: (pts: Pt[], press: number[]) => string;
    /** Where the pointer came to rest, and the wait until the stroke is straightened. */
    rest?: [number, number];
    hold?: ReturnType<typeof setTimeout>;
  } | null>(null);
  useEffect(() => () => clearTimeout(gesture.current?.hold), []);
  const w = p.size.w * p.scale;
  const h = p.size.h * p.scale;

  // Only pages near the screen are rendered.
  useEffect(() => {
    const el = host.current!;
    return watchNear(el, "800px 0px", setVisible);
  }, []);

  // Polygons, polylines and the area and length measures are drawn a corner per tap.
  const polyTool = p.tool === "polygon" || p.tool === "polyline" || (p.tool === "measure" && !!p.measureKind && p.measureKind !== "distance");
  const polyClosed = p.tool === "polygon" || (p.tool === "measure" && p.measureKind === "area");
  const [poly, setPoly] = useState<{ pts: Pt[]; hover: Pt | null } | null>(null);
  useEffect(() => setPoly(null), [p.tool, p.measureKind]);
  const finishPoly = (pts: Pt[], closed: boolean) => {
    setPoly(null);
    if (pts.length < 2) return;
    const id = newId();
    const measure = p.tool === "measure";
    p.onAdd({ id, page: p.index, kind: "ink", paths: [pts], poly: closed && pts.length > 2 ? "closed" : "open", color: p.color, width: measure ? 1 : p.stroke, ...(measure ? { measure: p.unit } : {}) });
    p.onSelect(id);
  };
  const addCorner = (at: Pt) => {
    const pts = poly?.pts ?? [];
    const near = (q: Pt) => Math.hypot(q[0] - at[0], q[1] - at[1]) * p.scale < 14;
    if (polyClosed && pts.length >= 3 && near(pts[0])) return finishPoly(pts, true);
    if (pts.length >= 2 && near(pts[pts.length - 1])) return finishPoly(pts, polyClosed);
    setPoly({ pts: [...pts, at], hover: null });
  };
  // Enter finishes the shape, Escape drops it.
  const polyKeys = useRef<(e: KeyboardEvent) => void>(() => {});
  polyKeys.current = (e) => {
    if (!poly) return;
    if (e.key === "Escape") setPoly(null);
    else if (e.key === "Enter") finishPoly(poly.pts, polyClosed);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const drawingPoly = !!poly;
  useEffect(() => {
    if (!drawingPoly) return;
    const on = (e: KeyboardEvent) => polyKeys.current(e);
    window.addEventListener("keydown", on, true);
    return () => window.removeEventListener("keydown", on, true);
  }, [drawingPoly]);

  // With a text tool in hand, read the text of the pages on screen ahead of the first drag.
  const textTool = TEXT_TOOLS.includes(p.tool);
  const { layout, index } = p;
  useEffect(() => {
    if (textTool && visible) layout(index).catch(() => {});
  }, [textTool, visible, layout, index]);

  // "Edit text": the page's paragraphs, read once the tool is in hand; the one under the pointer is outlined.
  const retext = p.tool === "retext";
  const [paras, setParas] = useState<Paragraph[] | null>(null);
  const [hover, setHover] = useState<Paragraph | null>(null);
  useEffect(() => {
    if (!retext || !visible || paras) return;
    let alive = true;
    layout(index)
      .then((l) => alive && setParas(paragraphsOf(l)))
      .catch(() => alive && setParas([]));
    return () => {
      alive = false;
    };
  }, [retext, visible, paras, layout, index]);

  // The page itself is fetched once it first comes near the screen, then kept.
  const near = visible || page !== null;
  const { onSize } = p;
  useEffect(() => {
    if (!near) return;
    let alive = true;
    p.doc
      .getPage(p.index + 1)
      .then((pg) => {
        if (!alive) return;
        setPage(pg);
        const v = pg.getViewport({ scale: 1 });
        onSize(p.index, v.width, v.height, pg.rotate);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [p.doc, p.index, near, onSize]);
  // Derived in the same render as the new size: marks never lag a frame behind a zoom.
  const vp: PageViewport | null = useMemo(() => page?.getViewport({ scale: p.scale }) ?? null, [page, p.scale]);

  // One object URL per image, kept while the image is on the page (re-creating them on every
  // change made images flicker while other marks were edited).
  const urlCache = useRef(new Map<Uint8Array, string>());
  const urls = useMemo(() => {
    const cache = urlCache.current;
    const live = new Set<Uint8Array>();
    const m = new Map<string, string>();
    for (const k of p.marks) {
      if (k.kind !== "image") continue;
      live.add(k.bytes);
      let u = cache.get(k.bytes);
      if (!u) cache.set(k.bytes, (u = URL.createObjectURL(new Blob([k.bytes as BlobPart], { type: k.fmt === "png" ? "image/png" : "image/jpeg" }))));
      m.set(k.id, u);
    }
    for (const [bytes, u] of cache)
      if (!live.has(bytes)) {
        URL.revokeObjectURL(u);
        cache.delete(bytes);
      }
    return m;
  }, [p.marks]);
  useEffect(() => {
    const cache = urlCache.current;
    return () => {
      cache.forEach((u) => URL.revokeObjectURL(u));
      cache.clear();
    };
  }, []);

  const toView = (q: Pt): Pt => (vp ? (vp.convertToViewportPoint(q[0], q[1]) as Pt) : [0, 0]);
  const toPdf = (e: { clientX: number; clientY: number }): Pt => {
    const r = host.current!.getBoundingClientRect();
    return vp ? (vp.convertToPdfPoint(e.clientX - r.left, e.clientY - r.top) as Pt) : [0, 0];
  };
  const screenBox = (pts: Pt[]) => {
    const v = pts.map(toView);
    const xs = v.map((q) => q[0]);
    const ys = v.map((q) => q[1]);
    return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  };
  const rectPts = (r: Rect): Pt[] => [
    [r.x, r.y],
    [r.x + r.w, r.y],
    [r.x + r.w, r.y + r.h],
    [r.x, r.y + r.h],
  ];

  /** Paper and ink colours of a page area, read from the rendered page (white and black until it has drawn). */
  const colours = (r: Rect): { ink: Rgb; paper: Rgb } => {
    const canvas = host.current?.querySelector("canvas");
    const ctx = canvas?.getContext("2d", { willReadFrequently: true });
    if (!canvas || !ctx || !canvas.width) return { ink: [0, 0, 0], paper: [1, 1, 1] };
    const c = canvas.getBoundingClientRect();
    const hr = host.current!.getBoundingClientRect();
    const s = screenBox(rectPts(r));
    const k = canvas.width / c.width;
    const x = Math.max(0, Math.floor((s.x + hr.left - c.left) * k));
    const y = Math.max(0, Math.floor((s.y + hr.top - c.top) * k));
    const cw = Math.min(canvas.width - x, Math.ceil(s.w * k));
    const ch = Math.min(canvas.height - y, Math.ceil(s.h * k));
    if (cw < 1 || ch < 1) return { ink: [0, 0, 0], paper: [1, 1, 1] };
    try {
      return inkAndPaper(ctx.getImageData(x, y, cw, ch).data);
    } catch {
      return { ink: [0, 0, 0], paper: [1, 1, 1] };
    }
  };

  /** "Edit text": the paragraph at `at` becomes a text box over its own lines, ready to type in. */
  /** The name of the font most of an area's text is set in ("" when the page hasn't loaded it yet). */
  const fontIn = async (box: Rect): Promise<string> => (page ? fontNameIn(page, box) : "");

  const retextAt = async (at: Pt) => {
    const para = paras && paragraphAt(paras, at);
    // A paragraph already turned into a box is picked up by its box, not made again.
    if (!para || p.marks.some((m) => m.kind === "text" && m.cover?.some((r) => overlaps(r, para.lines[0])))) {
      p.onSelect(null);
      return;
    }
    const id = newId();
    const { ink, paper } = colours(para.box);
    setHover(null);
    // Set like the page: its size, spacing, alignment, ink and the nearest face to its font.
    const { face, bold } = faceOf(await fontIn(para.box));
    const room = roomFor(paras ?? [], para, paragraphRtl(para.text));
    const { size, lh } = await fittedSize(para, face, bold);
    p.onAdd({ id, page: p.index, kind: "text", at: [room.x, para.at[1]], width: room.w, text: para.text, size, color: ink, align: para.align, lh, cover: para.lines, paper, face, bold });
    p.onSelect(id);
    p.onEdit(id);
  };

  // ---- pointer tools on the empty page ----
  const down = async (e: RPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !vp || palmIgnores(e.pointerType)) return;
    if (p.editing) {
      p.onEdit(null); // a tap outside finishes the text being typed
      return;
    }
    const at = toPdf(e);
    if (p.tool === "retext") {
      // Acted on when the pointer is let go without moving: a finger can still scroll the pages.
      gesture.current = { start: at, screen: [e.clientX, e.clientY] };
      return;
    }
    if (p.tool === "select") {
      p.onSelect(null);
      // A mouse or pen drag on empty paper draws a selection rectangle (a finger scrolls instead).
      if (e.pointerType !== "touch") {
        e.currentTarget.setPointerCapture(e.pointerId);
        gesture.current = { start: at, screen: [e.clientX, e.clientY] };
        setDraft({ kind: "marquee", a: at, b: at });
      }
      return;
    }
    // The new box takes focus; stop the browser's own mousedown from taking it back to the page.
    if (p.tool === "text" || p.tool === "note" || p.tool === "caret" || p.tool === "date" || FILL_TOOLS.includes(p.tool)) e.preventDefault();
    // "date" places today's date as an ordinary text box (editable later with Select).
    if (p.tool === "text" || p.tool === "date") {
      const date = p.tool === "date";
      const id = newId();
      // Kept inside the page; in an Arabic UI the tap marks the box's right edge (where writing starts).
      const r = host.current!.getBoundingClientRect();
      const [cx, cy] = [e.clientX - r.left, e.clientY - r.top];
      const px = Math.min((date ? 96 : 240) * p.scale, w - 16);
      const rtlUi = document.documentElement.dir === "rtl";
      const left = Math.max(8, Math.min(rtlUi ? cx - px : cx, w - 8 - px));
      const start = vp.convertToPdfPoint(left, cy) as Pt;
      p.onAdd({ id, page: p.index, kind: "text", at: start, width: px / p.scale, text: date ? todayLabel() : "", size: p.textSize, color: p.color, align: "start" });
      p.onSelect(id);
      if (!date) p.onEdit(id);
      return;
    }
    if (FILL_TOOLS.includes(p.tool)) {
      p.onAdd({ id: newId(), page: p.index, kind: "ink", color: p.color, ...fillMark(p.tool as FillKind, at, p.stroke) });
      return;
    }
    if (p.tool === "note" || p.tool === "caret") {
      const id = newId();
      p.onAdd({ id, page: p.index, kind: "note", at, text: "", color: p.color, ...(p.tool === "caret" ? { caret: true } : {}) });
      p.onSelect(id);
      p.onEdit(id);
      return;
    }
    if (polyTool) {
      e.preventDefault();
      addCorner(at);
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    gesture.current = { start: at, screen: [e.clientX, e.clientY], pts: [at] };
    if (FREEHAND.includes(p.tool)) {
      const g = gesture.current;
      g.stroke = liveStroke(toView);
      // A real pen on the plain pen tool: the line follows how hard it is pressed.
      if (p.tool === "ink" && e.pointerType === "pen" && e.pressure > 0) {
        g.press = [e.pressure];
        g.pressed = livePress(p.stroke, toView);
      }
      setDraft(inkDraft(g));
      holdFor(g, e);
    }
    if (p.tool === "eraser") erase(at, at, [], new Map());
    if (TEXT_TOOLS.includes(p.tool)) {
      const g = gesture.current;
      g.ready = p
        .layout(p.index)
        .then((l) => {
          g.layout = l;
          g.area = !hasText(l);
        })
        .catch(() => {
          g.area = true;
        });
    }
  };

  const move = (e: RPointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (retext && paras && vp && e.pointerType !== "touch") {
      const hit = paragraphAt(paras, toPdf(e));
      if (hit !== hover) setHover(hit);
    }
    if (poly && vp) setPoly({ ...poly, hover: toPdf(e) });
    if (!g || !vp) return;
    const at = toPdf(e);
    const before = g.last ?? g.start;
    g.last = at;
    if (draft?.kind === "marquee") setDraft({ kind: "marquee", a: g.start, b: at });
    else if (TEXT_TOOLS.includes(p.tool)) setDraft(markup(g, at));
    else if (p.tool === "eraser") {
      const d = draft?.kind === "erase" ? draft : null;
      erase(before, at, d?.ids ?? [], d?.cut ?? new Map());
    }
    else if (FREEHAND.includes(p.tool)) {
      // Every sample the pointer took since the last frame, not just the last one: smooth, fast strokes.
      // Once straightened, the shape stays until the pointer is let go.
      if (draft?.kind === "snap") return;
      const evs = e.nativeEvent.getCoalescedEvents?.() ?? [];
      for (const ev of evs.length ? evs : [e]) {
        g.pts!.push(toPdf(ev));
        g.press?.push(ev.pressure);
      }
      // The same list, not a copy of every point so far on each move; the path grows the same way.
      setDraft(inkDraft(g));
      holdFor(g, e);
    } else if (SHAPES.includes(p.tool)) {
      // Shift: lines at 45° steps, square boxes and round circles.
      const b = !e.shiftKey ? at : p.tool === "line" || p.tool === "arrow" ? constrainAngle(g.start, at) : squareCorner(g.start, at);
      setDraft({ kind: "shape", a: g.start, b });
    }
  };

  type Gesture = NonNullable<typeof gesture.current>;
  const inkDraft = (g: Gesture): Draft =>
    g.press && g.pressed ? { kind: "ink", pts: g.pts!, d: g.pressed(g.pts!, g.press), filled: true } : { kind: "ink", pts: g.pts!, d: (g.stroke ??= liveStroke(toView))(g.pts!) };

  /** Held still for a moment at the end of a pen stroke: it becomes the line or shape it looks like. */
  const holdFor = (g: Gesture, e: { clientX: number; clientY: number }) => {
    if (p.tool !== "ink") return;
    // A resting hand still trembles: only a real move starts the wait again.
    if (g.rest && Math.hypot(e.clientX - g.rest[0], e.clientY - g.rest[1]) < 5) return;
    g.rest = [e.clientX, e.clientY];
    clearTimeout(g.hold);
    g.hold = setTimeout(() => {
      if (gesture.current !== g) return;
      const shape = shapeOf(g.pts!);
      if (!shape) return;
      haptic();
      setDraft({ kind: "snap", shape });
    }, 550);
  };

  /** Wipes from `from` to `at`: marks under it go, or (`erasePart`) pen strokes lose that part only. */
  const erase = (from: Pt, at: Pt, ids: string[], cut: Map<string, Mark>) => {
    const tol = 8 / p.scale;
    const path: Pt[] = from === at ? [at] : [from, at];
    const gone = [...ids];
    const next = new Map(cut);
    for (const m of p.marks) {
      if (gone.includes(m.id)) continue;
      const now = next.get(m.id) ?? m;
      if (p.erasePart && now.kind === "ink" && !now.poly) {
        const left = cutInk(now, path, tol);
        if (!left) gone.push(m.id);
        else if (left !== now) next.set(m.id, left);
      } else if (erases(now, at, tol)) gone.push(m.id);
    }
    setDraft({ kind: "erase", ids: gone, cut: next });
  };

  /** What a text tool marks between the gesture's start and `at`: the text, or on a scan the dragged area. */
  const markup = (g: NonNullable<typeof gesture.current>, at: Pt): Draft | null => {
    if (g.area) {
      const r = spanRect(g.start, at);
      return r.w > 2 && r.h > 2 ? { kind: "sel", rects: [r], text: "" } : null;
    }
    const s = g.layout ? selectText(g.layout, g.start, at) : null;
    return s ? { kind: "sel", rects: s.rects, text: s.text } : null;
  };

  const up = async () => {
    const g = gesture.current;
    gesture.current = null;
    clearTimeout(g?.hold);
    let d = draft;
    setDraft(null);
    if (!g) return;
    if (p.tool === "retext") {
      if (g.last && Math.hypot(g.last[0] - g.start[0], g.last[1] - g.start[1]) * p.scale > 8) return;
      retextAt(g.start);
      return;
    }
    // A quick drag can end before the page's text was read: mark it now that it is.
    if (TEXT_TOOLS.includes(p.tool) && g.last && d?.kind !== "sel") {
      await g.ready;
      d = markup(g, g.last);
    }
    if (!d) return;
    if (d.kind === "marquee") {
      const r = spanRect(d.a, d.b);
      if (r.w * p.scale < 4 && r.h * p.scale < 4) return; // a click, not a drag
      const ids = marksIn(p.marks, r);
      if (ids.length > 1) p.onGroup(ids);
      else if (ids.length) p.onSelect(ids[0]);
      return;
    }
    if (d.kind === "erase") {
      const gone = d.ids;
      const cut = [...d.cut.values()].filter((m) => !gone.includes(m.id));
      if (cut.length) p.onErase(gone, cut);
      else if (gone.length) p.onRemoveMany(gone);
      return;
    }
    const base = { id: newId(), page: p.index };
    if (d.kind === "snap") {
      const look = { ...base, color: p.color, width: p.stroke };
      if (d.shape.kind === "polygon") p.onAdd({ ...look, kind: "ink", paths: [d.shape.pts], poly: "closed" });
      else p.onAdd({ ...look, ...d.shape });
      return;
    }
    if (d.kind === "sel" && d.rects.length && p.tool === "replace") {
      // Struck out at once; the new words are typed next.
      p.onAdd({ ...base, kind: "strike", rects: d.rects, text: d.text, color: p.color, replace: "", ...(p.stroke !== MID_WEIGHT ? { weight: p.stroke } : {}) });
      p.onSelect(base.id);
      p.onEdit(base.id);
      return;
    }
    if (d.kind === "sel" && d.rects.length && TEXT_TOOLS.includes(p.tool))
      p.onAdd({ ...base, kind: p.tool as "highlight", rects: d.rects, text: d.text, color: p.color, ...(p.stroke !== MID_WEIGHT ? { weight: p.stroke } : {}) });
    else if (d.kind === "ink" && d.pts.length) {
      // Drop samples that add nothing (under half a screen pixel off the curve): smaller files, same look.
      if (g.press && varies(g.press)) {
        const s = simplifyPress(d.pts, g.press, 0.5 / p.scale);
        p.onAdd({ ...base, kind: "ink", paths: [s.pts], press: [s.press], color: p.color, width: p.stroke });
        return;
      }
      const pts = simplify(d.pts, 0.5 / p.scale);
      if (p.tool === "marker") p.onAdd({ ...base, kind: "ink", paths: [pts], color: p.color, width: markerWidth(p.stroke), opacity: MARKER_OPACITY });
      else p.onAdd({ ...base, kind: "ink", paths: [pts], color: p.color, width: p.stroke });
    }
    else if (d.kind === "shape" && Math.hypot(d.a[0] - d.b[0], d.a[1] - d.b[1]) > 3) {
      if (p.tool === "redact") p.onAdd({ ...base, ...REDACT, color: [0, 0, 0], a: d.a, b: d.b });
      else if (p.tool === "cloud") p.onAdd({ ...base, kind: "rect", cloud: true, a: d.a, b: d.b, color: p.color, width: p.stroke });
      else if (p.tool === "callout") {
        // A callout: an arrow from the text to what it points at, and a text box at the arrow's tail,
        // on the side away from the point, typed into at once.
        const text = newId();
        const width = 160;
        const right = d.b[0] >= d.a[0];
        const at: Pt = [right ? d.b[0] + 4 : d.b[0] - 4 - width, d.b[1] + p.textSize * 0.75];
        p.onAddMany([
          { ...base, kind: "arrow", a: d.b, b: d.a, color: p.color, width: Math.min(p.stroke, 2) },
          { id: text, page: p.index, kind: "text", at, width, text: "", size: p.textSize, color: p.color, align: "start" },
        ]);
        p.onSelect(text);
        p.onEdit(text);
        return;
      }
      else if (p.tool === "measure") {
        p.onAdd({ ...base, kind: "line", a: d.a, b: d.b, color: p.color, width: 1, measure: p.unit });
        p.onSelect(base.id);
        return;
      }
      else if (p.tool === "field") {
        p.onAdd({ ...base, ...FIELD_LOOK, color: [...FIELD_LOOK.color], a: d.a, b: d.b, field: { kind: "text", name: "" } });
        p.onSelect(base.id);
        p.onEdit(base.id);
        return;
      }
      else if (p.tool === "link") {
        p.onAdd({ ...base, ...LINK_LOOK, color: [...LINK_LOOK.color], a: d.a, b: d.b, link: { url: "" } });
        p.onSelect(base.id);
        p.onEdit(base.id);
        return;
      }
      else p.onAdd({ ...base, kind: p.tool as "rect", a: d.a, b: d.b, color: p.color, width: p.stroke });
      // The new shape comes up selected, ready to move, resize or recolour.
      p.onSelect(base.id);
    }
  };

  // ---- moving and reshaping a selected mark ----
  const reshape = (m: Mark, h: Handle | null, start: Pt, at: Pt, dxScreen: number, shift = false): Mark => {
    if (!h) return moveMark(m, at[0] - start[0], at[1] - start[1]);
    if ("side" in h) return m.kind === "text" ? resizeTextBox(m, h.side, dxScreen / p.scale) : m;
    if ("end" in h) {
      if (m.kind !== "line" && m.kind !== "arrow") return m;
      return { ...m, [h.end]: shift ? constrainAngle(h.end === "a" ? m.b : m.a, at) : at };
    }
    switch (m.kind) {
      case "rect":
      case "ellipse": {
        const r = stretch(spanRect(m.a, m.b), h.corner, at, shift);
        return { ...m, a: [r.x, r.y], b: [r.x + r.w, r.y + r.h] };
      }
      case "image":
        return { ...m, box: stretch(m.box, h.corner, at, true) };
      case "ink": {
        const from = markBounds(m);
        return { ...m, paths: scalePaths(m.paths, from, stretch(from, h.corner, at, true)) };
      }
      default:
        return m;
    }
  };

  const grab = (e: RPointerEvent, m: Mark, h: Handle | null) => {
    if (!selectable || p.editing === m.id || palmIgnores(e.pointerType)) return;
    e.stopPropagation();
    e.preventDefault();
    if (p.editing) p.onEdit(null);
    const el = e.currentTarget as Element;
    const start = toPdf(e);
    const [sx, sy] = [e.clientX, e.clientY];
    // Shift (or Ctrl/Cmd) adds a mark to the selection, or takes it out.
    if (!h && (e.shiftKey || e.ctrlKey || e.metaKey)) {
      const cur = p.group.length ? p.group : p.selected && p.marks.some((x) => x.id === p.selected) ? [p.selected] : [];
      const next = cur.includes(m.id) ? cur.filter((x) => x !== m.id) : [...cur, m.id];
      if (next.length > 1) p.onGroup(next);
      else p.onSelect(next[0] ?? null);
      return;
    }
    // Dragging one of a selected group moves them all; a tap on one selects just it.
    if (!h && p.group.includes(m.id)) {
      el.setPointerCapture(e.pointerId);
      let moved: { dx: number; dy: number } | null = null;
      // Worked out once a frame from the newest pointer position, however often the pointer reports.
      const frame = perFrame((ev: PointerEvent) => {
        if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 3) return;
        let [cx, cy] = [ev.clientX, ev.clientY];
        if (ev.shiftKey) {
          if (Math.abs(cx - sx) > Math.abs(cy - sy)) cy = sy;
          else cx = sx;
        }
        const at = toPdf({ clientX: cx, clientY: cy });
        moved = { dx: at[0] - start[0], dy: at[1] - start[1] };
        setDraft({ kind: "group", ...moved });
      });
      const onMove = (ev: PointerEvent) => frame.push(ev);
      const onUp = () => {
        frame.flush();
        el.removeEventListener("pointermove", onMove as EventListener);
        el.removeEventListener("pointerup", onUp);
        el.removeEventListener("pointercancel", onUp);
        setDraft(null);
        if (moved) p.onMoveMany(p.group, moved.dx, moved.dy);
        else p.onSelect(m.id);
      };
      el.addEventListener("pointermove", onMove as EventListener);
      el.addEventListener("pointerup", onUp);
      el.addEventListener("pointercancel", onUp);
      return;
    }
    const wasSelected = p.selected === m.id;
    p.onSelect(m.id);
    el.setPointerCapture(e.pointerId);
    // What a moved mark lines up with: the page's edges and middle, and the other marks' edges and centres.
    const xs = [0, w / 2, w];
    const ys = [0, (p.size.h * p.scale) / 2, p.size.h * p.scale];
    for (const o of p.marks)
      if (o.id !== m.id) {
        const b = viewBox(o);
        xs.push(b.x, b.x + b.w / 2, b.x + b.w);
        ys.push(b.y, b.y + b.h / 2, b.y + b.h);
      }
    let last: Mark | null = null;
    // Snapping and reshaping run once a frame, with the newest pointer position.
    const frame = perFrame((ev: PointerEvent) => {
      // A small wobble while tapping to select isn't a move.
      if (!last && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 3) return;
      let [cx, cy] = [ev.clientX, ev.clientY];
      let guides: { gx: number | null; gy: number | null } = { gx: null, gy: null };
      if (!h) {
        if (ev.shiftKey) {
          // Shift keeps the move straight across or straight up and down.
          if (Math.abs(cx - sx) > Math.abs(cy - sy)) cy = sy;
          else cx = sx;
        } else {
          const moved = reshape(m, null, start, toPdf({ clientX: cx, clientY: cy }), 0);
          const s = snapBox(viewBox(moved), xs, ys, 6);
          cx += s.dx;
          cy += s.dy;
          guides = s;
        }
      }
      last = reshape(m, h, start, toPdf({ clientX: cx, clientY: cy }), cx - sx, ev.shiftKey);
      setDraft({ kind: "live", id: m.id, mark: last, gx: guides.gx, gy: guides.gy });
    });
    const onMove = (ev: PointerEvent) => frame.push(ev);
    const onUp = () => {
      frame.flush();
      el.removeEventListener("pointermove", onMove as EventListener);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      setDraft(null);
      if (last) p.onUpdate(m.id, last);
      // A tap on a text box or note that was already selected opens it for typing again.
      else if (wasSelected && !h && (m.kind === "text" || m.kind === "note" || isLink(m) || isMarkup(m))) p.onEdit(m.id);
    };
    el.addEventListener("pointermove", onMove as EventListener);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
  };

  // A mark as currently shown (live while dragging).
  const shown = <M extends Mark>(m: M): M =>
    draft?.kind === "live" && draft.id === m.id
      ? (draft.mark as M)
      : draft?.kind === "group" && p.group.includes(m.id)
        ? (moveMark(m, draft.dx, draft.dy) as M)
        : m;
  const inGroup = (id: string) => p.group.includes(id);

  /** Handles of a selected mark, in screen space. */
  const handles = (raw: Mark, m: Mark) => {
    const r = coarse() ? 10 : 6;
    const dot = (key: string, [x, y]: Pt, h: Handle, cursor: string) => (
      <circle key={key} className="handle" cx={x} cy={y} r={r} style={{ cursor }} onPointerDown={(e) => grab(e, raw, h)} />
    );
    if (m.kind === "line" || m.kind === "arrow") return [dot("a", toView(m.a), { end: "a" }, "move"), dot("b", toView(m.b), { end: "b" }, "move")];
    const box = m.kind === "rect" || m.kind === "ellipse" ? spanRect(m.a, m.b) : m.kind === "image" ? m.box : m.kind === "ink" ? markBounds(m) : null;
    if (!box) return null;
    const cs = corners(box);
    return cs.map((c, k) => {
      const v = toView(c);
      const o = toView(cs[(k + 2) % 4]);
      // A diagonal cursor matching the corner's direction on screen.
      const cursor = (v[0] - o[0]) * (v[1] - o[1]) > 0 ? "nwse-resize" : "nesw-resize";
      return dot(`c${k}`, v, { corner: k }, cursor);
    });
  };

  /** A mark's box on screen (a text box's height is read from the page, a note is its icon). */
  const viewBox = (m: Mark): Rect => {
    if (m.kind === "text") {
      const [x, y] = toView(m.at);
      const el = host.current?.querySelector<HTMLElement>(`[data-tid="${m.id}"]`);
      const hgt = el?.offsetHeight || m.size * (m.lh ?? TEXT_LH) * p.scale * Math.max(1, m.text.split("\n").length);
      return { x, y, w: m.width * p.scale, h: hgt };
    }
    if (m.kind === "note") return screenBox([m.at, [m.at[0] + 20, m.at[1] - 20]]);
    return screenBox(rectPts(markBounds(m)));
  };

  const sw = (n: number) => Math.max(1, n * p.scale);
  /** A cloud box's scalloped edge as an SVG path, on screen. */
  const cloudOf = (a: Pt, b: Pt) => {
    const [x0, y0, x1, y1] = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
    const { start, curves } = cloudCurves(x0, y0, x1, y1, cloudSize(x1 - x0, y1 - y0));
    return `M${toView(start).join(" ")} ` + curves.map((c) => "C" + c.map((q) => toView(q).join(" ")).join(" ")).join(" ") + " Z";
  };
  const selectable = !PASS_THROUGH.includes(p.tool);

  const drawMark = (raw: Mark) => {
    const m = shown(raw);
    const sel = p.selected === m.id || inGroup(m.id);
    const fresh = freshAt.current.get(m.id);
    const common = {
      "data-id": m.id,
      className: `mark${selectable ? " grab" : ""}${sel ? " selected" : ""}${fresh && renderAt - fresh < 400 ? " new" : ""}`,
      onPointerDown: (e: RPointerEvent<SVGGElement>) => grab(e, raw, null),
      onDoubleClick: () => (m.kind === "note" || isLink(m) || isMarkup(m) ? p.onEdit(m.id) : undefined),
    };
    const c = css((m as { color?: Rgb }).color ?? [0, 0, 0]);
    const look = m as { opacity?: number; dash?: boolean; width?: number };
    const dash = look.dash && look.width ? `${sw(look.width * 3)} ${sw(look.width * 2)}` : undefined;
    let body: React.ReactNode = null;
    let box: Rect | null = null;
    switch (m.kind) {
      case "highlight":
      case "underline":
      case "strike":
      case "squiggly":
        body = m.rects.map((r, i) => {
          const s = screenBox(rectPts(r));
          if (m.kind === "highlight") {
            const b = screenBox(rectPts(highlightBand(r, m.weight)));
            return <rect key={i} x={b.x} y={b.y} width={b.w} height={b.h} fill={css(m.color, 0.4)} className="hl-fill" />;
          }
          if (m.kind === "squiggly")
            return (
              <g key={i}>
                <rect x={s.x} y={s.y} width={s.w} height={s.h} fill="transparent" />
                <polyline points={squiggle(r, m.weight).map((q) => toView(q).join(",")).join(" ")} fill="none" stroke={c} strokeWidth={sw(markupLine(r.h, m.weight) * 0.8)} strokeLinejoin="round" />
              </g>
            );
          const y = m.kind === "underline" ? r.y + r.h * 0.05 : r.y + r.h * 0.45;
          const [a, b] = [toView([r.x, y]), toView([r.x + r.w, y])];
          return (
            <g key={i}>
              <rect x={s.x} y={s.y} width={s.w} height={s.h} fill="transparent" />
              <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={c} strokeWidth={sw(markupLine(r.h, m.weight))} />
            </g>
          );
        });
        box = screenBox(m.rects.flatMap(rectPts));
        if (m.kind === "strike" && m.replace !== undefined) {
          // A proofreader's replace: a caret after the struck words, the new words above it.
          const last = m.rects[m.rects.length - 1];
          const tip = replaceCaretAt(m);
          const ch = Math.max(5, Math.min(9, last.h * 0.6));
          const [ca, cb, cc] = caretPts(tip, ch).map(toView);
          const rtl = paragraphRtl(m.text ?? "");
          const [tx, ty] = toView([tip[0], last.y + last.h]);
          body = (
            <>
              {body}
              <polyline points={[ca, cb, cc].map((q) => q.join(",")).join(" ")} fill="none" stroke={c} strokeWidth={sw(1.2)} strokeLinecap="round" strokeLinejoin="round" />
              {m.replace && (
                <text className="ed-replace" x={tx} y={ty - 2 * p.scale} fill={c} fontSize={Math.max(8, last.h * 0.7) * p.scale} textAnchor={rtl ? "start" : "end"} direction={rtl ? "rtl" : "ltr"}>
                  {m.replace}
                </text>
              )}
            </>
          );
        } else if (m.comment || m.replies?.length) {
          // Says there is a comment: a small dot at the start of the marked words.
          const first = m.rects[0];
          const [dx, dy] = toView([paragraphRtl(m.text ?? "") ? first.x + first.w : first.x, first.y + first.h]);
          body = (
            <>
              {body}
              <circle className="ed-comment-dot" cx={dx} cy={dy} r={3.5 * Math.min(1.5, Math.max(0.8, p.scale))} fill={c} />
            </>
          );
        }
        break;
      case "ink": {
        if (m.poly) {
          const v = m.paths[0].map(toView);
          const d = `M${v.map((q) => q.join(" ")).join(" L")}${m.poly === "closed" ? " Z" : ""}`;
          const r = markBounds(m);
          const [mx, my] = toView([r.x + r.w / 2, r.y + r.h / 2]);
          body = (
            <>
              <path d={d} className="hit" />
              <path d={d} fill="none" stroke={c} strokeWidth={sw(m.width)} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={dash} opacity={m.opacity} />
              {m.measure && (
                <text className="ed-measure" x={mx} y={my + 3 * p.scale} fill={c} fontSize={9 * p.scale} textAnchor="middle" direction="ltr">
                  {polyLabel(m.paths[0], m.poly === "closed", m.measure)}
                </text>
              )}
            </>
          );
          box = screenBox(m.paths[0]);
          break;
        }
        const d = m.paths.map((path) => svgStroke(path, toView)).join(" ");
        const { press } = m;
        body = (
          <>
            <path d={d} className="hit" />
            {press ? (
              <path d={polygonsPath(m.paths.flatMap((path, i) => pressPolygons(path, press[i], m.width)), toView)} fill={c} opacity={m.opacity} />
            ) : (
              <path d={d} fill="none" stroke={c} strokeWidth={sw(m.width)} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={dash} opacity={m.opacity} />
            )}
          </>
        );
        box = screenBox(m.paths.flat());
        break;
      }
      case "rect":
      case "ellipse": {
        const s = screenBox([m.a, m.b]);
        const cloud = m.kind === "rect" && m.cloud ? cloudOf(m.a, m.b) : null;
        const shape = cloud ? (
          <path d={cloud} />
        ) :
          m.kind === "rect" ? (
            <rect x={s.x} y={s.y} width={s.w} height={s.h} />
          ) : (
            <ellipse cx={s.x + s.w / 2} cy={s.y + s.h / 2} rx={s.w / 2} ry={s.h / 2} />
          );
        body = (
          <>
            <g className="hit">{shape}</g>
            {!!m.fill && (
              <g fill={c} fillOpacity={m.fill * (m.opacity ?? 1)} stroke="none">
                {shape}
              </g>
            )}
            <g fill="none" stroke={c} strokeWidth={sw(m.width)} strokeDasharray={dash} opacity={m.opacity}>
              {shape}
            </g>
            {m.kind === "rect" && m.field?.name && (
              <text className="ed-field-name" x={s.x + s.w - 4} y={s.y + Math.min(s.h - 4, 12)} fill={c} textAnchor="end" direction="ltr">
                {m.field.kind === "radio" && m.field.choice ? `${m.field.name}: ${m.field.choice}` : m.field.name}
              </text>
            )}
          </>
        );
        box = s;
        break;
      }
      case "line":
      case "arrow": {
        const [a, b] = [toView(m.a), toView(m.b)];
        const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
        // Same size as in the saved PDF (write.ts arrowHead), in page points.
        const len = Math.max(8, m.width * 4) * p.scale;
        const head = (k: number) => [b[0] - len * Math.cos(ang + k), b[1] - len * Math.sin(ang + k)];
        const d = `M${a.join(" ")} L${b.join(" ")}`;
        const tip = m.kind === "arrow" ? `M${head(0.45).join(" ")} L${b.join(" ")} L${head(-0.45).join(" ")}` : "";
        // A measure line: bars across its ends and its length over its middle (as in the saved file).
        const bar = 5 * p.scale;
        const [nx, ny] = [Math.sin(ang) * bar, -Math.cos(ang) * bar];
        const bars = m.kind === "line" && m.measure ? `M${a[0] - nx} ${a[1] - ny} L${a[0] + nx} ${a[1] + ny} M${b[0] - nx} ${b[1] - ny} L${b[0] + nx} ${b[1] + ny}` : "";
        body = (
          <>
            <path d={d + tip} className="hit" />
            <g fill="none" stroke={c} strokeWidth={sw(m.width)} strokeLinecap={bars ? "butt" : "round"} strokeLinejoin="round" opacity={m.opacity}>
              <path d={d} strokeDasharray={dash} />
              {tip && <path d={tip} />}
              {bars && <path d={bars} />}
            </g>
            {m.kind === "line" && m.measure && (
              <text className="ed-measure" x={(a[0] + b[0]) / 2} y={(a[1] + b[1]) / 2 - 5 * p.scale} fill={c} fontSize={9 * p.scale} textAnchor="middle" direction="ltr">
                {measureLabel(m.a, m.b, m.measure)}
              </text>
            )}
          </>
        );
        box = screenBox([m.a, m.b]);
        break;
      }
      case "note": {
        if (m.caret) {
          const pts = caretPts(m.at).map(toView);
          const s = screenBox(caretPts(m.at));
          body = (
            <g>
              <rect x={s.x - 4} y={s.y - 4} width={s.w + 8} height={s.h + 8} fill="transparent" />
              <polyline points={pts.map((q) => q.join(",")).join(" ")} fill="none" stroke={c} strokeWidth={sw(1.4)} strokeLinecap="round" strokeLinejoin="round" />
            </g>
          );
          box = s;
          break;
        }
        const s = screenBox([m.at, [m.at[0] + 20, m.at[1] - 20]]);
        if (m.file) {
          // An attached file: a paperclip on a tile (as written in the PDF).
          const k = s.w / 20;
          const q = (x: number, y: number) => `${s.x + x * k} ${s.y + y * k}`;
          body = (
            <g>
              <rect x={s.x} y={s.y} width={s.w} height={s.h} rx={3} fill={c} stroke="rgba(0,0,0,.45)" />
              <path d={`M${q(12, 5)} L${q(12, 14)} C${q(12, 17)} ${q(6, 17)} ${q(6, 14)} L${q(6, 6)} C${q(6, 3)} ${q(10, 3)} ${q(10, 6)} L${q(10, 13)}`} fill="none" stroke="rgba(0,0,0,.8)" strokeWidth={1.2 * k} strokeLinecap="round" />
            </g>
          );
          box = s;
          break;
        }
        body = (
          <g>
            <rect x={s.x} y={s.y} width={s.w} height={s.h} rx={3} fill={c} stroke="rgba(0,0,0,.45)" />
            {[0.32, 0.5, 0.68].map((f, i) => (
              <line key={i} x1={s.x + s.w * 0.2} x2={s.x + s.w * (i === 2 ? 0.6 : 0.8)} y1={s.y + s.h * f} y2={s.y + s.h * f} stroke="rgba(0,0,0,.7)" strokeWidth={1.2} />
            ))}
          </g>
        );
        box = s;
        break;
      }
      case "image": {
        const s = screenBox(rectPts(m.box));
        body = m.behind ? (
          <rect x={s.x} y={s.y} width={s.w} height={s.h} fill="transparent" />
        ) : (
          <image href={urls.get(m.id)} x={s.x} y={s.y} width={s.w} height={s.h} preserveAspectRatio="none" />
        );
        box = s;
        break;
      }
      case "text":
        return null; // HTML, below
    }
    return (
      <g key={m.id} {...common}>
        {body}
        {sel && box && <rect className="sel-box" x={box.x - 4} y={box.y - 4} width={box.w + 8} height={box.h + 8} />}
        {sel && m.id !== "draft" && !p.group.length && handles(raw, m)}
      </g>
    );
  };

  const selMark = p.marks.find((m) => m.id === p.selected) ?? null;
  const drawn = draft?.kind === "erase" ? p.marks.filter((m) => !draft.ids.includes(m.id)).map((m) => draft.cut.get(m.id) ?? m) : p.marks;
  useEffect(() => {
    const now = new Map(drawn.filter((m) => m.kind !== "text" && m.id !== "draft").map((m) => [m.id, m]));
    const before = lastDrawn.current;
    lastDrawn.current = now;
    if (!before || reducedMotion()) return;
    const gone = [...before.values()].filter((m) => !now.has(m.id) && !p.marks.some((x) => x.id === m.id));
    if (!gone.length) return;
    setGhosts((g) => [...g, ...gone]);
    setTimeout(() => setGhosts((g) => g.filter((x) => !gone.includes(x))), EXIT_MS);
  }, [drawn, p.marks]);
  // The box around a selected group on this page (the floating bar goes above it).
  const groupMarks = p.group.length ? p.marks.filter((m) => inGroup(m.id)) : [];
  const groupBox: Rect | null = groupMarks.length
    ? (() => {
        const bs = groupMarks.map(viewBox);
        const x = Math.min(...bs.map((b) => b.x));
        const y = Math.min(...bs.map((b) => b.y));
        return { x, y, w: Math.max(...bs.map((b) => b.x + b.w)) - x, h: Math.max(...bs.map((b) => b.y + b.h)) - y };
      })()
    : null;
  const texts = p.marks.filter((m): m is Extract<Mark, { kind: "text" }> => m.kind === "text");
  // Text boxes are HTML over the drawing, so the marks are drawn in layers that keep the order:
  // the marks under the first text box, then text boxes, then the marks over them, and so on.
  // An image put under the page's words is drawn below the page instead (see .ed-behind).
  const layers = layersOf(drawn);
  const behind = drawn.filter((m): m is Extract<Mark, { kind: "image" }> => m.kind === "image" && !!m.behind);
  const drawText = (raw: Extract<Mark, { kind: "text" }>) => {
        const m = shown(raw);
        const [x, y] = toView(m.at);
        const family = m.face === "naskh" ? NASKH : undefined;
        const weight = m.bold ? 700 : undefined;
        const px = m.size * p.scale;
        const lh = m.lh ?? TEXT_LH;
        // The first baseline one size under the top, as in the saved file (see `drawTextBox`).
        const shift = px - baselineIn(family ?? FONT_UI, weight ?? 400, px, lh * px);
        const style = {
          left: x,
          top: y + shift,
          width: m.width * p.scale,
          fontSize: px,
          color: css(m.color),
          textAlign: m.align,
          lineHeight: lh,
          ...(family ? { fontFamily: family } : {}),
          ...(weight ? { fontWeight: weight } : {}),
          // A chosen direction holds for every line (otherwise each line follows its first letter).
          ...(m.dir ? { direction: m.dir, unicodeBidi: "isolate" as const } : {}),
          ...(m.cover && !m.text.trim() ? { minHeight: lh * px } : {}),
        };
        if (p.editing === m.id)
          return (
            <TextEditor
              key={m.id}
              style={style}
              value={m.text}
              onDone={(text) => {
                p.onEdit(null);
                // Emptied: a plain box goes; one made from the page's text stays, so its words stay deleted.
                if (!text.trim() && !m.cover) p.onRemove(m.id);
                else if (text !== m.text) p.onUpdate(m.id, { text } as Partial<Mark>);
              }}
            />
          );
        const sel = p.selected === m.id || inGroup(m.id);
        const single = p.selected === m.id;
        return (
          <div
            key={m.id}
            data-tid={m.id}
            className={`ed-text${selectable ? " grab" : ""}${sel ? " selected" : ""}`}
            style={style}
            onPointerDown={(e) => grab(e, raw, null)}
            onDoubleClick={() => p.onEdit(m.id)}
          >
            {m.text}
            {single && (
              <>
                <span className="handle side start" onPointerDown={(e) => grab(e, raw, { side: -1 })} />
                <span className="handle side end" onPointerDown={(e) => grab(e, raw, { side: 1 })} />
              </>
            )}
          </div>
        );
  };
  const note = p.marks.find((m): m is Extract<Mark, { kind: "note" }> => m.kind === "note" && m.id === p.editing);
  const marked = p.marks.find((m): m is Markup => isMarkup(m) && m.id === p.editing);
  /** Where a markup's comment opens: under its last line, at the line's start. */
  const under = (m: Markup): Pt => {
    const r = m.rects[m.rects.length - 1];
    return [paragraphRtl(m.text ?? "") ? r.x + r.w - 20 : r.x, r.y - 4];
  };

  return (
    <div ref={host} className="ed-page" style={{ width: w, height: h }}>
      {visible && <PageView doc={p.doc} pageNumber={p.index + 1} scale={p.scale} night={false} highlights={NO_HIGHLIGHTS} width={w} height={h} />}
      {vp && behind.length > 0 && (
        <svg className="ed-behind" width={w} height={h} aria-hidden>
          {behind.map((m) => {
            const b = screenBox(rectPts(m.box));
            return <image key={m.id} href={urls.get(m.id)} x={b.x} y={b.y} width={b.w} height={b.h} preserveAspectRatio="none" />;
          })}
        </svg>
      )}
      {vp && (
        <div
          className={`ed-overlay tool-${p.tool}`}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={() => {
            clearTimeout(gesture.current?.hold);
            gesture.current = null;
            setDraft(null);
          }}
        >
          <svg width={w} height={h}>
            {/* Boxes made from the page's text hide the lines they replace. */}
            {texts.map((m) =>
              m.cover?.map((r, i) => {
                const s = screenBox(rectPts(r));
                return <rect key={`${m.id}-c${i}`} x={s.x} y={s.y} width={s.w} height={s.h} fill={css(m.paper ?? [1, 1, 1])} pointerEvents="none" />;
              }),
            )}
            {retext &&
              hover &&
              (() => {
                const s = screenBox(rectPts(hover.box));
                return <rect className="para-hover" x={s.x - 3} y={s.y - 3} width={s.w + 6} height={s.h + 6} rx={4} />;
              })()}
            {layers[0].marks.map(drawMark)}
            {/* Marks just deleted shrink away (not drawn ones: the eraser already hid those). */}
            {ghosts.map((m) => (
              <g key={`gone-${m.id}`} className="mark-leaving" pointerEvents="none">
                {drawMark(m)}
              </g>
            ))}
            {draft?.kind === "sel" &&
              draft.rects.map((r, i) => {
                const s = screenBox(rectPts(r));
                return <rect key={i} x={s.x} y={s.y} width={s.w} height={s.h} fill={css(p.color, 0.35)} />;
              })}
            {draft?.kind === "snap" &&
              (() => {
                const s = draft.shape;
                const look = { fill: "none", stroke: css(p.color), strokeWidth: sw(p.stroke), strokeLinecap: "round", strokeLinejoin: "round" } as const;
                if (s.kind === "polygon") return <polygon points={s.pts.map((q) => toView(q).join(",")).join(" ")} {...look} />;
                const [a, b] = [toView(s.a), toView(s.b)];
                if (s.kind === "line") return <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} {...look} />;
                const r = screenBox([s.a, s.b]);
                if (s.kind === "rect") return <rect x={r.x} y={r.y} width={r.w} height={r.h} {...look} />;
                return <ellipse cx={r.x + r.w / 2} cy={r.y + r.h / 2} rx={r.w / 2} ry={r.h / 2} {...look} />;
              })()}
            {draft?.kind === "ink" && draft.filled && <path d={draft.d} fill={css(p.color)} />}
            {draft?.kind === "ink" && !draft.filled && (
              <path
                d={draft.d}
                fill="none"
                stroke={css(p.color)}
                strokeWidth={sw(p.tool === "marker" ? markerWidth(p.stroke) : p.stroke)}
                opacity={p.tool === "marker" ? MARKER_OPACITY : undefined}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            {draft?.kind === "live" && draft.gx != null && <line className="guide" x1={draft.gx} x2={draft.gx} y1={0} y2={h} />}
            {draft?.kind === "live" && draft.gy != null && <line className="guide" x1={0} x2={w} y1={draft.gy} y2={draft.gy} />}
            {poly &&
              (() => {
                const v = [...poly.pts, ...(poly.hover ? [poly.hover] : [])].map(toView);
                const first = v[0];
                return (
                  <g className="ed-poly-draft">
                    <polyline points={v.map((q) => q.join(",")).join(" ")} fill="none" stroke={css(p.color)} strokeWidth={sw(p.tool === "measure" ? 1 : p.stroke)} strokeLinejoin="round" />
                    {poly.pts.map((q, i) => {
                      const [x, y] = toView(q);
                      return <circle key={i} cx={x} cy={y} r={i === 0 && polyClosed ? 6 : 3} fill={i === 0 && polyClosed ? "none" : css(p.color)} stroke={css(p.color)} />;
                    })}
                    {p.tool === "measure" && poly.pts.length + (poly.hover ? 1 : 0) >= 2 && (
                      <text className="ed-measure" x={first[0]} y={first[1] - 8} fill={css(p.color)} fontSize={11} direction="ltr">
                        {polyLabel([...poly.pts, ...(poly.hover ? [poly.hover] : [])], polyClosed, p.unit)}
                      </text>
                    )}
                  </g>
                );
              })()}
            {draft?.kind === "marquee" &&
              (() => {
                const s = screenBox([draft.a, draft.b]);
                return <rect className="marquee" x={s.x} y={s.y} width={s.w} height={s.h} />;
              })()}
            {draft?.kind === "shape" &&
              drawMark(
                p.tool === "redact"
                  ? { id: "draft", page: p.index, ...REDACT, color: [0, 0, 0], a: draft.a, b: draft.b }
                  : p.tool === "cloud"
                    ? { id: "draft", page: p.index, kind: "rect", cloud: true, a: draft.a, b: draft.b, color: p.color, width: p.stroke }
                    : { id: "draft", page: p.index, kind: p.tool as "rect", a: draft.a, b: draft.b, color: p.color, width: p.stroke },
              )}
          </svg>
          {layers.slice(1).map((l, i) => (
            <Fragment key={i}>
              {l.texts.map(drawText)}
              {l.marks.length > 0 && (
                <svg className="ed-layer" width={w} height={h}>
                  {l.marks.map(drawMark)}
                </svg>
              )}
            </Fragment>
          ))}
          {p.answers?.map((a) => {
            const s = screenBox(rectPts(a.rect));
            return (
              <div
                key={a.name}
                className={`ed-answer${p.tool === "select" ? " grab" : ""}`}
                style={{ left: s.x, top: s.y, width: s.w, height: s.h, fontSize: Math.max(9, Math.min(s.h * 0.62, 16 * p.scale)) }}
                onPointerDown={(e) => {
                  if (p.tool !== "select") return;
                  e.stopPropagation();
                  p.onField?.(a.name);
                }}
              >
                <bdi>{a.text}</bdi>
              </div>
            );
          })}
          {/* The bar fades out where it stood when nothing is selected any more. */}
          <Presence show={!!(selMark && p.selBar && draft?.kind !== "live" && p.editing !== selMark.id) || !!(groupBox && p.selBar && draft?.kind !== "group")}>
            {selMark && p.selBar && draft?.kind !== "live" && p.editing !== selMark.id && <SelBar box={viewBox(selMark)} pageW={w}>{p.selBar}</SelBar>}
            {groupBox && p.selBar && draft?.kind !== "group" && <SelBar box={groupBox} pageW={w}>{p.selBar}</SelBar>}
          </Presence>
          {/* A selected markup with a comment shows it, as a note does. */}
          {selMark && isMarkup(selMark) && p.editing !== selMark.id && (selMark.comment?.trim() || selMark.replace || selMark.replies?.length || selMark.status) && (() => {
            const [x, y] = toView(under(selMark));
            const nw = noteWidth(w);
            return (
              <div className="ed-note ed-note-view" dir="auto" style={{ left: Math.max(8, Math.min(x, w - nw - 8)), top: y + 6, maxWidth: nw, width: "auto" }} onPointerDown={(e) => e.stopPropagation()} onDoubleClick={() => p.onEdit(selMark.id)}>
                {selMark.replace !== undefined ? t.edReplaceBy(selMark.replace) : selMark.comment}
                {selMark.replies?.map((r, i) => (
                  <span key={i} className="ed-note-reply" dir="auto">
                    {r.text}
                  </span>
                ))}
                {selMark.status && <span className="ed-note-state">{t.edStatusNames[selMark.status]}</span>}
              </div>
            );
          })()}
          {/* A selected note shows what it says (the page only shows its icon); a double tap edits it. */}
          {selMark?.kind === "note" && p.editing !== selMark.id && (selMark.text.trim() || selMark.replies?.length || selMark.status) && (() => {
            const [x, y] = toView(selMark.at);
            const nw = noteWidth(w);
            return (
              <div className="ed-note ed-note-view" dir="auto" style={{ left: Math.max(8, Math.min(x, w - nw - 8)), top: y + 20 * p.scale + 6, maxWidth: nw, width: "auto" }} onPointerDown={(e) => e.stopPropagation()} onDoubleClick={() => p.onEdit(selMark.id)}>
                {selMark.text}
                {selMark.replies?.map((r, i) => (
                  <span key={i} className="ed-note-reply" dir="auto">
                    {r.text}
                  </span>
                ))}
                {selMark.status && <span className="ed-note-state">{t.edStatusNames[selMark.status]}</span>}
              </div>
            );
          })()}
          {marked && (() => {
            const replacing = marked.kind === "strike" && marked.replace !== undefined;
            const [x, y] = toView(under(marked));
            return (
              <NoteEditor
                at={[x, y]}
                pageW={w}
                quote={marked.text}
                placeholder={replacing ? t.edReplaceWithHint : t.edCommentHint}
                value={(replacing ? marked.replace : marked.comment) ?? ""}
                replies={marked.replies ?? []}
                status={marked.status}
                onPatch={(patch) => p.onUpdate(marked.id, patch as Partial<Mark>)}
                onDone={(text) => {
                  p.onEdit(null);
                  // An empty replacement leaves a plain strike-out.
                  if (replacing) p.onUpdate(marked.id, { replace: text.trim() ? text : undefined } as Partial<Mark>);
                  else if (text !== (marked.comment ?? "")) p.onUpdate(marked.id, { comment: text.trim() ? text : undefined } as Partial<Mark>);
                }}
                // "Delete" takes the words off the mark; the mark itself stays (Delete on the page removes it).
                onDelete={() => {
                  p.onEdit(null);
                  p.onUpdate(marked.id, (replacing ? { replace: undefined } : { comment: undefined, replies: undefined, status: undefined }) as Partial<Mark>);
                }}
              />
            );
          })()}
          {note && <NoteEditor at={toView(note.at)} pageW={w} value={note.text} file={note.file} onSaveFile={p.onSaveFile} replies={note.replies ?? []} status={note.status} onPatch={(patch) => p.onUpdate(note.id, patch as Partial<Mark>)} onDone={(text) => {
            p.onEdit(null);
            if (!text.trim() && !note.text && !note.file && !note.replies?.length) p.onRemove(note.id);
            else if (text !== note.text) p.onUpdate(note.id, { text } as Partial<Mark>);
          }} onDelete={() => {
            p.onEdit(null);
            p.onRemove(note.id);
          }} />}
        </div>
      )}
    </div>
  );
}

/**
 * Text being typed is kept when the editor goes away for any reason (blur, a tap elsewhere, a tool
 * change). The unmount is checked a tick later so React's dev double-mount doesn't count as leaving.
 */
function useCommit(initial: string, onDone: (text: string) => void) {
  const [text, setText] = useState(initial);
  const latest = useRef(initial);
  const done = useRef(false);
  const cb = useRef(onDone);
  cb.current = onDone;
  const finish = () => {
    if (done.current) return;
    done.current = true;
    cb.current(latest.current);
  };
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      setTimeout(() => !mounted.current && finish(), 0);
    };
  }, []);
  const change = (v: string) => {
    latest.current = v;
    setText(v);
  };
  const skip = () => (done.current = true);
  return { text, change, finish, skip };
}

function useFocus(ref: React.RefObject<HTMLTextAreaElement | null>) {
  useEffect(() => {
    const go = () => {
      const el = ref.current;
      if (!el || document.activeElement === el) return;
      el.focus();
      el.selectionStart = el.selectionEnd = el.value.length;
    };
    go();
    const id = requestAnimationFrame(go);
    return () => cancelAnimationFrame(id);
  }, [ref]);
}

function TextEditor({ style, value, onDone }: { style: React.CSSProperties; value: string; onDone(text: string): void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const { text, change, finish } = useCommit(value, onDone);
  useFocus(ref);
  useEffect(() => {
    const el = ref.current!;
    const fit = () => {
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight}px`;
    };
    fit();
    // A book face may still be loading: measure again once it is in.
    let live = true;
    void document.fonts?.ready.then(() => live && fit());
    return () => {
      live = false;
    };
  }, [text, style.fontFamily, style.fontSize]);
  return (
    <textarea
      ref={ref}
      className="ed-text editing"
      dir="auto"
      // Spelling is checked by the system's dictionary for the text's own language.
      spellCheck
      lang={spellLang(text)}
      style={style}
      value={text}
      rows={1}
      onPointerDown={(e) => e.stopPropagation()}
      onChange={(e) => change(e.target.value)}
      onBlur={finish}
      onKeyDown={(e) => {
        if (e.key === "Escape") ref.current?.blur();
        e.stopPropagation();
      }}
    />
  );
}


/** The language a typed text is checked in: Arabic when its letters are mostly Arabic. */
const spellLang = (text: string) => (/\p{L}/u.test(text) ? (detectRtl(text) ? "ar" : "en") : document.documentElement.lang || undefined);
/** A note's editor: 240px, or on a phone-sized page all of its width but a margin, with room to type. */
const noteWidth = (pageW: number) => (pageW < 480 ? Math.max(160, pageW - 16) : 240);

type NotePatch = { replies?: Reply[]; status?: NoteStatus };

function NoteEditor({ at, pageW, value, quote, placeholder, file, onSaveFile, replies, status, onPatch, onDone, onDelete }: { at: Pt; pageW: number; value: string; quote?: string; placeholder?: string; file?: { name: string; bytes: Uint8Array }; onSaveFile?(name: string, bytes: Uint8Array): void; replies: Reply[]; status?: NoteStatus; onPatch(p: NotePatch): void; onDone(text: string): void; onDelete(): void }) {
  const t = useT();
  const ref = useRef<HTMLTextAreaElement>(null);
  const [reply, setReply] = useState("");
  const send = () => {
    if (!reply.trim()) return;
    onPatch({ replies: [...replies, { text: reply.trim(), date: Date.now() }] });
    setReply("");
  };
  const { text, change, finish, skip } = useCommit(value, onDone);
  useFocus(ref);
  const w = noteWidth(pageW);
  const left = Math.max(8, Math.min(at[0], pageW - w - 8));
  return (
    <div className="ed-note" style={{ left, top: at[1] + 6, width: w }} onPointerDown={(e) => e.stopPropagation()}>
      {file && (
        <button className="btn btn-ghost btn-sm ed-note-file" onClick={() => onSaveFile?.(file.name, file.bytes)}>
          <Paperclip size={ICON.sm} />
          <bdi>{t.edAttachSave(file.name)}</bdi>
        </button>
      )}
      {/* The words a markup marks, so the comment reads against them. */}
      {quote?.trim() && (
        <q className="ed-note-quote" dir="auto">
          {quote.trim()}
        </q>
      )}
      <textarea
        ref={ref}
        dir="auto"
        spellCheck
        lang={spellLang(text)}
        rows={4}
        placeholder={placeholder}
        aria-label={placeholder}
        value={text}
        onChange={(e) => change(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") finish();
          e.stopPropagation();
        }}
      />
      {replies.length > 0 && (
        <ol className="ed-replies">
          {replies.map((r, i) => (
            <li key={i}>
              <span dir="auto">{r.text}</span>
              <button className="icon-btn" aria-label={t.edReplyDelete} title={t.edReplyDelete} onClick={() => onPatch({ replies: replies.filter((_, j) => j !== i) })}>
                <X size={ICON.sm} />
              </button>
            </li>
          ))}
        </ol>
      )}
      <div className="ed-reply">
        <input
          className="text-input"
          dir="auto"
          spellCheck
          lang={spellLang(reply)}
          value={reply}
          placeholder={t.edReply}
          aria-label={t.edReply}
          onChange={(e) => setReply(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") send();
            e.stopPropagation();
          }}
        />
        <button className="icon-btn" aria-label={t.edReplySend} title={t.edReplySend} disabled={!reply.trim()} onClick={send}>
          <SendHorizontal size={ICON.sm} className="flip-rtl" />
        </button>
      </div>
      <label className="ed-status">
        <span>{t.edStatus}</span>
        <select value={status ?? ""} onChange={(e) => onPatch({ status: (e.target.value || undefined) as NoteStatus | undefined })}>
          {(["", "accepted", "rejected", "done"] as const).map((k) => (
            <option key={k} value={k}>
              {t.edStatusNames[k]}
            </option>
          ))}
        </select>
      </label>
      <div className="ed-note-actions">
        <NoteButtons
          onDelete={() => {
            skip();
            onDelete();
          }}
          onDone={finish}
        />
      </div>
    </div>
  );
}

/** The selected mark's actions, floating above it (below it when there's no room above). */
function SelBar({ box, pageW, children }: { box: Rect; pageW: number; children: React.ReactNode }) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const [bw, setBw] = useState(0);
  useEffect(() => setBw(ref.current?.offsetWidth ?? 0), [children]);
  const above = box.y - 58 >= 0;
  const top = above ? box.y - 58 : box.y + box.h + 16;
  const left = Math.max(4, Math.min(box.x + box.w / 2 - bw / 2, pageW - bw - 4));
  return (
    <div ref={ref} className="ed-selbar" role="toolbar" aria-label={t.edSelection} style={{ left, top }} onKeyDown={onRovingKey} onFocusCapture={onRovingFocus} onPointerDown={(e) => e.stopPropagation()}>
      {children}
    </div>
  );
}

function NoteButtons({ onDelete, onDone }: { onDelete(): void; onDone(): void }) {
  const t = useT();
  return (
    <>
      <button className="btn btn-ghost btn-sm" onClick={onDelete}>
        {t.edDelete}
      </button>
      <button className="btn btn-primary btn-sm" onClick={onDone}>
        {t.edDone}
      </button>
    </>
  );
}
