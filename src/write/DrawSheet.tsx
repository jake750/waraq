import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { createPortal } from "react-dom";
import { Check, Eraser, Grid3x3, Highlighter, PenLine, Redo2, Undo2, X } from "lucide-react";
import { simplify } from "../editor/geometry";
import { livePress, simplifyPress, varies } from "../editor/pen";
import type { Pt } from "../editor/marks";
import { useT } from "../i18n";
import { BACK_DIALOG, useBack } from "../shell/back";
import { ICON } from "../shell/icons";
import { haptic } from "../ui/haptic";
import { eraseInk, INK_COLORS, INK_W, INK_WIDTHS, inkPicture, paperPath, PAPER_STEP, sheetFor, straighten, strokePath, type Drawing, type InkPaper, type Stroke } from "./ink";
import { useW } from "./strings";

type Tool = "pen" | "hl" | "erase";
const HOLD_MS = 550;
const ERASER = 14;
const PAPERS: InkPaper[] = ["none", "lines", "grid", "dots"];

/** A sheet to draw on with the pen, a finger or the mouse. `start`: a drawing opened again. */
export default function DrawSheet({ start, onDone, onClose }: { start: Drawing | null; onDone(d: Drawing, picture: string): void; onClose(): void }) {
  const t = useT();
  const w = useW();
  const svg = useRef<SVGSVGElement>(null);
  const live = useRef<SVGPathElement>(null);
  const [size, setSize] = useState<[number, number]>([start?.w ?? INK_W, start?.h ?? 1000]);
  const [strokes, setStrokes] = useState<Stroke[]>(start?.strokes ?? []);
  const [past, setPast] = useState<Stroke[][]>([]);
  const [future, setFuture] = useState<Stroke[][]>([]);
  const [tool, setTool] = useState<Tool>("pen");
  const [color, setColor] = useState(INK_COLORS[0]);
  const [width, setWidth] = useState(INK_WIDTHS[1]);
  const [paper, setPaper] = useState<InkPaper>(start?.paper ?? "none");
  const [asking, setAsking] = useState(false);
  const leave = () => (past.length && !asking ? setAsking(true) : onClose());
  useBack(true, leave, BACK_DIALOG);

  // The sheet has the screen's shape, also after the tablet is turned; an opened drawing keeps its size.
  // What Undo and Redo can bring back needs its room too.
  const root = useRef<HTMLDivElement>(null);
  const inked = useRef<Stroke[][]>([]);
  inked.current = [strokes, ...past, ...future];
  // The words lose the focus: the on-screen keyboard would stay open and take half of the sheet.
  useEffect(() => root.current?.focus({ preventScroll: true }), []);
  useEffect(() => {
    const box = svg.current?.parentElement;
    if (!box || start) return;
    const fit = () => {
      if (now.current || !box.clientWidth || !box.clientHeight) return;
      const next = sheetFor(box.clientWidth / box.clientHeight, [...new Set(inked.current.flat())]);
      setSize((old) => (old[0] === next[0] && old[1] === next[1] ? old : next));
    };
    fit();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(fit);
    ro.observe(box);
    return () => ro.disconnect();
  }, [start]);

  const commit = (next: Stroke[]) => {
    if (next === strokes) return;
    setPast((p) => [...p.slice(-99), strokes]);
    setFuture([]);
    setStrokes(next);
  };
  const undo = () => {
    if (!past.length) return;
    setFuture([strokes, ...future]);
    setStrokes(past[past.length - 1]);
    setPast(past.slice(0, -1));
  };
  const redo = () => {
    if (!future.length) return;
    setPast([...past, strokes]);
    setStrokes(future[0]);
    setFuture(future.slice(1));
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        leave();
      } else if ((e.ctrlKey || e.metaKey) && (e.code === "KeyZ" || e.code === "KeyY")) {
        e.preventDefault();
        if (e.code === "KeyY" || e.shiftKey) redo();
        else undo();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  const now = useRef<{ id: number; pts: Pt[]; press: number[]; draw: (p: Pt[], q: number[]) => string; shape: Pt[][] | null; timer: number; at: Pt; touch: boolean } | null>(null);
  const penSeen = useRef(false);
  const place = (e: { clientX: number; clientY: number }): Pt => {
    // The sheet may be smaller than its box (an upright drawing on a wide screen): ask where it really is.
    const m = svg.current!.getScreenCTM();
    if (!m) return [0, 0];
    const on = (v: number, max: number) => Math.min(max, Math.max(0, Math.round(v * 10) / 10));
    return [on((e.clientX - m.e) / m.a, size[0]), on((e.clientY - m.f) / m.d, size[1])];
  };
  const inkWidth = tool === "hl" ? width * 3.5 : width;

  const clearLive = () => {
    clearTimeout(now.current?.timer);
    now.current = null;
    const path = live.current!;
    path.setAttribute("d", "");
    path.removeAttribute("fill");
    path.removeAttribute("stroke");
  };
  const down = (e: RPointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    // The palm often lands before the pen: its line goes, and the pen writes.
    if (now.current?.touch && e.pointerType === "pen") clearLive();
    // The desk around a sheet of another shape takes no ink: the picture would not have it.
    const m = svg.current!.getScreenCTM();
    if (now.current || !m || e.clientX < m.e || e.clientY < m.f || e.clientX > m.e + size[0] * m.a || e.clientY > m.f + size[1] * m.d) return;
    // Once a pen has been used, a palm resting on the screen draws nothing.
    if (e.pointerType === "pen") penSeen.current = true;
    else if (e.pointerType === "touch" && penSeen.current) return;
    e.preventDefault();
    setAsking(false);
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = place(e);
    now.current = { id: e.pointerId, pts: [p], press: [e.pointerType === "pen" ? e.pressure || 0.5 : 0.5], draw: livePress(inkWidth), shape: null, timer: 0, at: p, touch: e.pointerType === "touch" };
    move(e);
  };
  const move = (e: RPointerEvent<SVGSVGElement>) => {
    const n = now.current;
    if (!n || n.id !== e.pointerId) return;
    if (n.shape) return;
    const evs = e.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const ev of evs.length ? evs : [e.nativeEvent]) {
      const p = place(ev);
      const last = n.pts[n.pts.length - 1];
      if (n.pts.length > 1 && Math.hypot(p[0] - last[0], p[1] - last[1]) < 0.8) continue;
      n.pts.push(p);
      n.press.push(e.pointerType === "pen" ? ev.pressure || 0.5 : 0.5);
    }
    const path = live.current!;
    if (tool === "erase") {
      path.setAttribute("d", `M${n.pts.map((p) => p.join(" ")).join("L")}`);
      return;
    }
    path.setAttribute("d", n.draw(n.pts, n.press));
    const p = n.pts[n.pts.length - 1];
    if (Math.hypot(p[0] - n.at[0], p[1] - n.at[1]) > 6 || !n.timer) {
      n.at = p;
      clearTimeout(n.timer);
      if (tool === "pen")
        n.timer = window.setTimeout(() => {
          const shape = straighten(n.pts);
          if (!shape || now.current !== n) return;
          n.shape = shape;
          haptic();
          const { d } = strokePath({ color, width: inkWidth, paths: shape });
          path.setAttribute("d", d);
          path.setAttribute("fill", "none");
          path.setAttribute("stroke", color);
        }, HOLD_MS);
    }
  };
  const up = (e: RPointerEvent<SVGSVGElement>) => {
    const n = now.current;
    if (!n || n.id !== e.pointerId) return;
    clearLive();
    if (e.type === "pointercancel") return;
    if (tool === "erase") return commit(eraseInk(strokes, n.pts, ERASER));
    if (n.shape) return commit([...strokes, { color, width: inkWidth, paths: n.shape }]);
    const base = { color, width: inkWidth, ...(tool === "hl" ? { hl: true } : {}) };
    if (varies(n.press)) {
      const s = simplifyPress(n.pts, n.press, 0.6);
      commit([...strokes, { ...base, paths: [s.pts], press: [s.press] }]);
    } else commit([...strokes, { ...base, paths: [simplify(n.pts, 0.6)] }]);
  };

  const done = () => {
    if (!strokes.length) return onClose();
    const d: Drawing = { v: 1, w: size[0], h: size[1], paper, strokes };
    onDone(d, inkPicture(d));
  };

  const tools: [Tool, string, typeof PenLine][] = [
    ["pen", w.drawPen, PenLine],
    ["hl", w.drawHl, Highlighter],
    ["erase", w.drawErase, Eraser],
  ];
  return createPortal(
    <div className="dw" ref={root} tabIndex={-1} role="dialog" aria-modal="true" aria-label={w.draw}>
      <header className="w-bar">
        <button type="button" className="icon-btn" onClick={leave} aria-label={t.close} title={t.close}>
          <X size={ICON.md} />
        </button>
        <span className="w-grow" />
        <button type="button" className="icon-btn" onClick={undo} disabled={!past.length} aria-label={t.edUndo} title={t.edUndo}>
          <Undo2 size={ICON.md} className="flip-rtl" />
        </button>
        <button type="button" className="icon-btn" onClick={redo} disabled={!future.length} aria-label={t.edRedo} title={t.edRedo}>
          <Redo2 size={ICON.md} className="flip-rtl" />
        </button>
        <button type="button" className="icon-btn" onClick={() => setPaper(PAPERS[(PAPERS.indexOf(paper) + 1) % PAPERS.length])} aria-label={`${w.paper}: ${w.papers[paper]}`} title={`${w.paper}: ${w.papers[paper]}`}>
          <Grid3x3 size={ICON.md} />
        </button>
        <button type="button" className="btn btn-primary btn-sm" onClick={done}>
          <Check size={ICON.sm} />
          {w.done}
        </button>
      </header>
      {asking && (
        <div className="dw-ask" role="alert">
          <span>{w.drawLeave}</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            {w.discard}
          </button>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setAsking(false)}>
            {w.keepOn}
          </button>
        </div>
      )}
      <div className="dw-page">
        <svg ref={svg} viewBox={`0 0 ${size[0]} ${size[1]}`} preserveAspectRatio="xMidYMin meet" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} aria-label={w.draw} data-tool={tool}>
          <rect className="dw-sheet" width={size[0]} height={size[1]} />
          {paper !== "none" && <path className={`dw-paper${paper === "dots" ? " dw-dots" : ""}`} d={paperPath(paper, size[0], Math.max(size[1], PAPER_STEP))} />}
          {strokes.map((s, i) => {
            const { d, filled } = strokePath(s);
            return <path key={i} d={d} className={s.hl ? "dw-hl" : undefined} fill={filled ? s.color : "none"} stroke={filled ? "none" : s.color} strokeWidth={s.width} strokeLinecap="round" strokeLinejoin="round" />;
          })}
          <path ref={live} className={tool === "erase" ? "dw-eraser" : tool === "hl" ? "dw-hl" : undefined} strokeLinecap="round" strokeLinejoin="round" style={tool === "erase" ? { strokeWidth: ERASER * 2 } : { fill: color, strokeWidth: inkWidth }} />
        </svg>
      </div>
      <footer className="dw-tools">
        <div className="segmented" role="group" aria-label={w.draw}>
          {tools.map(([id, label, Icon]) => (
            <button key={id} type="button" aria-pressed={tool === id} onClick={() => setTool(id)} aria-label={label} title={label}>
              <Icon size={ICON.md} />
            </button>
          ))}
        </div>
        {tool !== "erase" && (
          <>
            <div className="w-dots" role="group" aria-label={w.textColor}>
              {INK_COLORS.map((c) => (
                <button key={c} type="button" className="w-dot" style={{ background: c }} aria-pressed={color === c} aria-label={w.colorNames[c] ?? c} title={w.colorNames[c]} onClick={() => setColor(c)} />
              ))}
            </div>
            <div className="w-dots" role="group" aria-label={w.drawWidth}>
              {INK_WIDTHS.map((v, i) => (
                <button key={v} type="button" className="dw-width" aria-pressed={width === v} aria-label={`${w.drawWidth} ${i + 1}`} onClick={() => setWidth(v)}>
                  <i style={{ width: v + 3, height: v + 3 }} />
                </button>
              ))}
            </div>
          </>
        )}
      </footer>
    </div>,
    document.body,
  );
}
