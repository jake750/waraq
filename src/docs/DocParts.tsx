// Pieces of the document editor: popovers, colour and table pickers, the ruler, page setup, the
// outline and comments, word count, and the search over every menu.

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import type { Editor } from "@tiptap/react";
import { Check, Files, Search, ScrollText, Trash2 } from "lucide-react";
import { PAPER_MM, PAPERS } from "../convert/paper";
import { useT } from "../i18n";
import type { MoreItem } from "../reader/MoreMenu";
import { BACK_DIALOG, useBack } from "../shell/back";
import { ICON } from "../shell/icons";
import { matchWords } from "../text/fold";
import { onRovingKey } from "../ui/roving";
import { countText, type Counts } from "../write/engine";
import { DEFAULT_SETUP, type PageSetup } from "../write/export";
import { headingsOf } from "../write/nodes";
import { suggestionsOf } from "../write/review";
import { useW } from "../write/strings";
import WSheet from "../write/WSheet";
import { PX_MM, readMinutes, type Comment, type Swap } from "./docs";
import { pageBox } from "./pages";
import type { Stop } from "../write/stops";
import { CommentCard, commentPos, SuggestionCard } from "./Rail";
import { useD } from "./words";

/** A button that opens a small panel under it. The panel lives under <body>: toolbars scroll and clip. */
export function Pop({ label, icon, text, pressed, children, className }: { label: string; icon?: ReactNode; text?: string; pressed?: boolean; children(close: () => void): ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const close = () => setOpen(false);
  useBack(open, close, BACK_DIALOG);
  useLayoutEffect(() => {
    const el = box.current;
    if (!open || !el || !btn.current) return;
    const b = btn.current.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    el.style.left = `${Math.max(8, Math.min(innerWidth - r.width - 8, b.left + b.width / 2 - r.width / 2))}px`;
    const below = b.bottom + 6;
    el.style.top = `${below + r.height > innerHeight - 8 ? Math.max(8, b.top - r.height - 6) : below}px`;
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      btn.current?.focus();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open]);
  return (
    <>
      <button ref={btn} type="button" className={`w-tool${text ? " w-tool-text" : ""}${className ? ` ${className}` : ""}`} aria-haspopup="dialog" aria-expanded={open} aria-pressed={pressed} aria-label={label} title={label} onClick={() => setOpen(!open)}>
        {icon}
        {text}
      </button>
      {open &&
        createPortal(
          <>
            <div className="w-pop-scrim" onClick={close} onMouseDown={(e) => e.preventDefault()} />
            <div ref={box} className="w-pop" role="dialog" aria-label={label} onMouseDown={(e) => !(e.target as HTMLElement).closest("input,select,textarea,label") && e.preventDefault()} onKeyDown={(e) => e.stopPropagation()}>
              {children(close)}
            </div>
          </>,
          document.body,
        )}
    </>
  );
}

const PALETTE = [
  "#000000", "#434343", "#666666", "#999999", "#cccccc", "#efefef", "#ffffff",
  "#a61c00", "#cc0000", "#e69138", "#f1c232", "#6aa84f", "#3c78d8", "#674ea7",
  "#e6b8af", "#f4cccc", "#fce5cd", "#fff2cc", "#d9ead3", "#c9daf8", "#d9d2e9",
];
export function ColorPick({ value, onPick, none }: { value: string | null; onPick(c: string | null): void; none: string }) {
  const w = useW();
  // React's onChange speaks while a colour is still being looked for; the element's own `change` comes once it is chosen.
  const own = useRef<HTMLInputElement>(null);
  const pick = useRef(onPick);
  pick.current = onPick;
  useEffect(() => {
    const el = own.current!;
    const on = () => pick.current(el.value);
    el.addEventListener("change", on);
    return () => el.removeEventListener("change", on);
  }, []);
  return (
    <div className="dc-colors">
      <button type="button" className="btn btn-sm btn-ghost" onClick={() => onPick(null)}>
        {none}
      </button>
      <div className="dc-palette" onKeyDown={onRovingKey}>
        {PALETTE.map((c) => (
          <button key={c} type="button" className="w-dot" style={{ background: c }} aria-pressed={value?.toLowerCase() === c} aria-label={c} title={c} onClick={() => onPick(c)} />
        ))}
      </div>
      <label className="dc-custom">
        {w.customColor}
        <input ref={own} type="color" defaultValue={/^#[0-9a-f]{6}$/i.test(value ?? "") ? value! : "#1a73e8"} />
      </label>
    </div>
  );
}

export function TablePick({ onPick }: { onPick(rows: number, cols: number): void }) {
  const w = useW();
  const [at, setAt] = useState<[number, number]>([3, 3]);
  return (
    <div className="dc-tablepick">
      <div
        role="grid"
        aria-label={w.table}
        tabIndex={0}
        onKeyDown={(e) => {
          const d = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, document.dir === "rtl" ? 1 : -1], ArrowRight: [0, document.dir === "rtl" ? -1 : 1] }[e.key];
          if (d) setAt([Math.min(8, Math.max(1, at[0] + d[0])), Math.min(8, Math.max(1, at[1] + d[1]))]);
          else if (e.key === "Enter") onPick(...at);
          else return;
          e.preventDefault();
        }}
      >
        {Array.from({ length: 64 }, (_, i) => {
          const [r, c] = [Math.floor(i / 8) + 1, (i % 8) + 1];
          return <button key={i} type="button" tabIndex={-1} data-on={r <= at[0] && c <= at[1] ? "" : undefined} aria-label={`${r} × ${c}`} onPointerEnter={() => setAt([r, c])} onClick={() => onPick(r, c)} />;
        })}
      </div>
      <p dir="ltr">{`${at[0]} × ${at[1]}`}</p>
    </div>
  );
}

const SYMBOLS = "© ® ™ ° § ¶ † ‡ • … – — « » “ ” ‘ ’ ← → ↑ ↓ ↔ ⇐ ⇒ ± × ÷ ≠ ≈ ≤ ≥ ∞ √ ∑ π Ω µ ½ ¼ ¾ ² ³ € £ ¥ $ ﷼ ₪ ₺ ٪ ؟ ؛ ، ٭ ﷺ ﷲ ✓ ✗ ★ ☆ ● ○ ■ □ ▲ ▼ ♠ ♥ ♦ ♣ ☎ ✉ ✂ ♪".split(" ");
const EMOJI = "😀 😁 😂 🙂 😉 😍 🤔 😎 😢 😡 👍 👎 👏 🙏 💪 👋 ✌️ 👌 🤝 ✍️ ❤️ 💔 ⭐ 🔥 ✨ 🎉 🎁 🎓 📚 📖 📝 📌 📎 📅 ⏰ 📞 📧 💡 🔍 🔒 ✅ ❌ ⚠️ ❓ ❗ 💰 🛒 🏠 🚗 ✈️ 🌙 ☀️ 🌧️ 🌹 🌴 🕌 🕋 🍽️ ☕ 🍎 ⚽ 🎵 📷 💻 📱".split(" ");
export function CharSheet({ kind, onPick, onClose }: { kind: "symbol" | "emoji" | null; onPick(c: string): void; onClose(): void }) {
  const w = useW();
  return (
    <WSheet show={!!kind} title={kind === "emoji" ? w.emoji : w.symbols} onClose={onClose}>
      <div className="dc-chars" onKeyDown={onRovingKey}>
        {(kind === "emoji" ? EMOJI : SYMBOLS).map((c) => (
          <button key={c} type="button" onClick={() => onPick(c)}>
            {c}
          </button>
        ))}
      </div>
    </WSheet>
  );
}

export type ParaEdges = { /** Pixels at 100 %, from the text's own edges. */ start: number; end: number; first: number; rtl: boolean; stops: Stop[] };
type Drag = { key: string; x: number; was: number; now: number; /** From the ruler to the foot of the screen. */ down: number };
/** The line that follows what is dragged on a ruler, and what it measures now. */
const Guide = ({ at, long, mm, side }: { at: number; long: number; mm: number; side?: boolean }) => {
  const d = useD();
  const text = d.cm(String(Math.round(mm) / 10));
  return <em className="dc-guide" data-side={side || undefined} style={side ? { top: at, inlineSize: long } : { left: at, blockSize: long }}><bdi>{text}</bdi></em>;
};
/** The centimetres on a ruler, counted both ways from the margin: [place in mm, number]. */
const marksOf = (zero: number, mm: number) =>
  Array.from({ length: Math.floor(mm / 10) + 1 }, (_, i) => i - Math.floor(zero / 10))
    .map((n): [number, number] => [zero + n * 10, Math.abs(n)])
    .filter(([at, n]) => n > 0 && at > 3 && at < mm - 3);
/** The page's width in centimetres: the side margins, and the edges of the paragraph being written. */
/** `onStop`: the ruler (`i` null) or one of the paragraph's tab stops was pressed, at this place on the screen. */
export function Ruler({ setup, zoom, onMargins, para, onPara, onStops, onStop }: { setup: PageSetup; zoom: number; onMargins(left: number, right: number): void; para: ParaEdges | null; onPara(p: Partial<ParaEdges>): void; onStops(list: Stop[]): void; onStop(i: number | null, at: number, x: number, y: number): void }) {
  const d = useD();
  const box = pageBox(setup);
  const [drag, setDrag] = useState<Drag | null>(null);
  const mm = box.w / PX_MM;
  const at = (key: string, v: number) => (drag?.key === key ? drag.now : v);
  const left = at("left", setup.margins[3]);
  const right = at("right", setup.margins[1]);
  const px = (v: number) => v * PX_MM * zoom;
  const inner = box.w - (left + right) * PX_MM;
  /** `grow`: +1 when its value grows towards the right of the screen. */
  const handle = (key: string, label: string, value: number, grow: 1 | -1, unit: number, fix: (v: number) => number, put: (v: number) => void) => ({
    role: "slider",
    tabIndex: 0,
    "data-key": key,
    "aria-label": label,
    title: label,
    "aria-valuenow": Math.round(value),
    "aria-valuemin": 0,
    "aria-valuemax": 800,
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      const desk = e.currentTarget.closest(".dc-desk-scroll");
      setDrag({ key, x: e.clientX, was: value, now: value, down: desk ? desk.getBoundingClientRect().bottom - e.currentTarget.parentElement!.getBoundingClientRect().bottom : 0 });
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => drag?.key === key && setDrag({ ...drag, now: fix(drag.was + ((e.clientX - drag.x) * grow) / (unit * zoom)) }),
    onPointerUp: () => {
      if (drag?.key === key && drag.now !== drag.was) put(drag.now);
      setDrag(null);
    },
    onPointerCancel: () => setDrag(null),
    onKeyDown: (e: React.KeyboardEvent) => {
      const by = { ArrowLeft: -grow, ArrowRight: grow }[e.key];
      if (!by) return;
      e.preventDefault();
      put(fix(value + by * (unit === 1 ? 10 : 1)));
    },
  });
  const side = (other: number) => (v: number) => Math.max(0, Math.min(80, mm - 40 - other, Math.round(v)));
  const snap = (v: number) => Math.round(v / PX_MM) * PX_MM;
  const p = para && { start: at("start", para.start), end: at("end", para.end), first: at("first", para.start + para.first) };
  // The first line keeps its distance from the rest while the paragraph's edge is dragged.
  const firstAt = p && para ? (drag?.key === "start" ? p.start + para.first : p.first) : 0;
  const edge = para?.rtl ? "right" : "left";
  const far = para?.rtl ? "left" : "right";
  const nearMargin = px(para?.rtl ? right : left);
  const farMargin = px(para?.rtl ? left : right);
  const toward = para?.rtl ? -1 : 1;
  /** Stops land on half millimetres. */
  const stopAt = (v: number) => Math.round(((Math.round((v / PX_MM) * 2) / 2) * PX_MM) * 10) / 10;
  const zero = para?.rtl ? mm - right : left;
  const guide = (() => {
    if (!drag) return null;
    const k = drag.key;
    if (k === "left" || k === "right") return { at: k === "left" ? px(left) : box.w * zoom - px(right), mm: drag.now };
    const fromFar = k === "end";
    const v = drag.now * zoom + (fromFar ? farMargin : nearMargin);
    return { at: fromFar === !para?.rtl ? box.w * zoom - v : v, mm: drag.now / PX_MM };
  })();
  return (
    <div
      className="dc-ruler"
      dir="ltr"
      style={{ width: box.w * zoom, "--cm": `${px(10)}px`, "--zero": `${px(zero)}px` } as React.CSSProperties}
      data-drag={drag ? "" : undefined}
      onClick={(e) => {
        if (!para || (e.target as HTMLElement).closest("b")) return;
        const r = e.currentTarget.getBoundingClientRect();
        const v = ((para.rtl ? r.right - e.clientX : e.clientX - r.left) - nearMargin) / zoom;
        if (v > 4 && v < inner) onStop(null, stopAt(v), e.clientX, r.bottom + 4);
      }}
    >
      <i style={{ left: px(left), right: px(right) }} />
      {marksOf(zero, mm).map(([at, n]) => (
        <span key={at} style={{ left: px(at) }}>
          {n}
        </span>
      ))}
      {guide && <Guide at={guide.at} mm={guide.mm} long={drag!.down} />}
      <b {...handle("left", d.rulerLeft, left, 1, PX_MM, side(right), (v) => onMargins(v, right))} style={{ left: 0, width: Math.max(16, px(left)) }} />
      <b {...handle("right", d.rulerRight, right, -1, PX_MM, side(left), (v) => onMargins(left, v))} style={{ right: 0, width: Math.max(16, px(right)) }} />
      {para?.stops.map((s, i) => {
        const key = `stop${i}`;
        const h = handle(key, `${d.stop}: ${d.stops[s.kind]}`, s.at, toward, 1, (v) => Math.max(5, Math.min(inner, stopAt(v))), (v) => onStops(para.stops.map((x, k) => (k === i ? { ...x, at: v } : x))));
        const away = (e: PointerEvent<HTMLElement>) => Math.abs(e.clientY - e.currentTarget.getBoundingClientRect().bottom) > 36;
        const drop = () => onStops(para.stops.filter((_, k) => k !== i));
        return (
          <b
            key={key}
            className="dc-stop"
            {...h}
            data-kind={s.kind}
            data-rtl={para.rtl || undefined}
            style={{ [edge]: nearMargin + at(key, s.at) * zoom }}
            onPointerUp={(e) => {
              // Pulled off the ruler: gone. Pressed and not moved: what can be done with it.
              if (drag?.key === key && away(e)) drop();
              else if (drag?.key === key && drag.now === drag.was) onStop(i, s.at, e.clientX, e.currentTarget.getBoundingClientRect().bottom + 4);
              else return h.onPointerUp();
              setDrag(null);
            }}
            onKeyDown={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              if (e.key === "Delete" || e.key === "Backspace") drop();
              else if (e.key === "Enter" || e.key === " ") onStop(i, s.at, r.left, r.bottom + 4);
              else return h.onKeyDown(e);
              e.preventDefault();
            }}
          />
        );
      })}
      {p && para && (
        <>
          <b className="dc-tab" {...handle("first", d.clauseFirst, para.start + para.first, toward, 1, (v) => Math.max(0, Math.min(inner - 80, snap(v))), (v) => onPara({ first: v - para.start }))} style={{ [edge]: nearMargin + firstAt * zoom }} />
          <b className="dc-tab" {...handle("start", d.clauseStart, para.start, toward, 1, (v) => Math.max(0, Math.min(inner - para.end - 80, snap(v))), (v) => onPara({ start: v, first: Math.max(-v, para.first) }))} style={{ [edge]: nearMargin + p.start * zoom }} />
          <b className="dc-tab" {...handle("end", d.clauseEnd, para.end, -toward as 1 | -1, 1, (v) => Math.max(0, Math.min(inner - para.start - 80, snap(v))), (v) => onPara({ end: v }))} style={{ [far]: farMargin + p.end * zoom }} />
        </>
      )}
    </div>
  );
}

/** The height of the page being written on, with its top and bottom margins to drag. */
export function SideRuler({ setup, zoom, top: paperTop, onMargins }: { setup: PageSetup; zoom: number; /** How far down its page is, at 100 %. */ top: number; onMargins(top: number, bottom: number): void }) {
  const d = useD();
  const box = pageBox(setup);
  const [drag, setDrag] = useState<{ bottom: boolean; y: number; was: number; now: number; across: number } | null>(null);
  const top = drag && !drag.bottom ? drag.now : setup.margins[0];
  const bottom = drag?.bottom ? drag.now : setup.margins[2];
  const px = (v: number) => v * PX_MM * zoom;
  const mm = box.h / PX_MM;
  const fix = (v: number, other: number) => Math.max(0, Math.min(80, mm - 60 - other, Math.round(v)));
  const handle = (isBottom: boolean) => {
    const value = isBottom ? bottom : top;
    const put = (v: number) => (isBottom ? onMargins(setup.margins[0], v) : onMargins(v, setup.margins[2]));
    return {
      role: "slider",
      tabIndex: 0,
      "aria-orientation": "vertical" as const,
      "aria-label": isBottom ? d.rulerBottom : d.rulerTop,
      title: isBottom ? d.rulerBottom : d.rulerTop,
      "aria-valuenow": value,
      "aria-valuemin": 0,
      "aria-valuemax": 80,
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        const r = e.currentTarget.parentElement!.getBoundingClientRect();
        const sheet = e.currentTarget.closest(".dc-canvas")?.querySelector(".dc-sheet")?.getBoundingClientRect();
        setDrag({ bottom: isBottom, y: e.clientY, was: value, now: value, across: sheet ? (sheet.left > r.left ? sheet.right - r.right : r.left - sheet.left) : 0 });
      },
      onPointerMove: (e: PointerEvent<HTMLElement>) => drag && setDrag({ ...drag, now: fix(drag.was + ((e.clientY - drag.y) * (isBottom ? -1 : 1)) / (PX_MM * zoom), isBottom ? top : bottom) }),
      onPointerUp: () => {
        if (drag && drag.now !== drag.was) put(drag.now);
        setDrag(null);
      },
      onPointerCancel: () => setDrag(null),
      onKeyDown: (e: React.KeyboardEvent) => {
        const by = { ArrowUp: isBottom ? 1 : -1, ArrowDown: isBottom ? -1 : 1 }[e.key];
        if (!by) return;
        e.preventDefault();
        put(fix(value + by, isBottom ? top : bottom));
      },
    };
  };
  return (
    <div className="dc-ruler dc-vruler" style={{ height: box.h * zoom, top: paperTop * zoom }}>
      <i style={{ top: px(top), bottom: px(bottom) }} />
      {marksOf(top, mm).map(([at, n]) => (
        <span key={at} style={{ top: px(at) }}>
          {n}
        </span>
      ))}
      {drag && <Guide side at={drag.bottom ? box.h * zoom - px(bottom) : px(top)} mm={drag.now} long={drag.across} />}
      <b {...handle(false)} style={{ top: 0, height: Math.max(12, px(top)) }} />
      <b {...handle(true)} style={{ bottom: 0, height: Math.max(12, px(bottom)) }} />
    </div>
  );
}

export function SetupSheet({ show, setup, pageless, onSet, onDefault, onClose }: { show: boolean; setup: PageSetup; pageless: boolean; onSet(p: Partial<PageSetup>): void; onDefault(): void; onClose(): void }) {
  const w = useW();
  const same = (m: number[]) => m.every((v, i) => v === setup.margins[i]);
  const sides = [w.marginTop, w.marginRight, w.marginBottom, w.marginLeft];
  const d = useD();
  const field = (k: "firstHeader" | "firstFooter" | "evenHeader" | "evenFooter", label: string) => (
    <label className="field">
      <span className="field-label">{label}</span>
      <input className="text-input" dir={setup[k] ? "auto" : undefined} value={setup[k] ?? ""} onChange={(e) => onSet({ [k]: e.target.value })} />
    </label>
  );
  return (
    <WSheet show={show} title={w.pageSetup} onClose={onClose} wide>
      <div className="segmented dc-modes" role="group" aria-label={d.pageMode}>
        {[false, true].map((k) => (
          <button key={String(k)} type="button" aria-pressed={pageless === k} onClick={() => onSet({ pageless: k })}>
            {k ? <ScrollText size={ICON.sm} aria-hidden /> : <Files size={ICON.sm} aria-hidden />}
            {k ? d.pageless : d.pages}
          </button>
        ))}
      </div>
      {pageless && (
        <div className="dc-setup">
          <div className="pref">
            <span className="field-label">{d.textWidth}</span>
            <div className="segmented" role="group" aria-label={d.textWidth}>
              {(["narrow", "medium", "wide", "full"] as const).map((k) => (
                <button key={k} type="button" aria-pressed={(setup.width ?? "medium") === k} onClick={() => onSet({ width: k })}>
                  {d.widths[k]}
                </button>
              ))}
            </div>
          </div>
          <div className="pref">
            <span className="field-label">{w.pageColor}</span>
            <ColorPick value={setup.color} none={w.white} onPick={(color) => onSet({ color })} />
          </div>
        </div>
      )}
      <div className="dc-setup" hidden={pageless}>
        <label className="field">
          <span className="field-label">{w.paperSize}</span>
          <select className="text-input" value={setup.size} onChange={(e) => onSet({ size: e.target.value as PageSetup["size"] })}>
            {PAPERS.map((s) => (
              <option key={s} value={s}>
                {`${w.sizes[s]} \u2066(${PAPER_MM[s].map((v) => Math.round(v) / 10).join(" × ")})\u2069`}
              </option>
            ))}
          </select>
        </label>
        <div className="pref">
          <span className="field-label">{w.orientation}</span>
          <div className="segmented" role="group" aria-label={w.orientation}>
            <button type="button" aria-pressed={!setup.landscape} onClick={() => onSet({ landscape: false })}>
              {w.portrait}
            </button>
            <button type="button" aria-pressed={setup.landscape} onClick={() => onSet({ landscape: true })}>
              {w.landscape}
            </button>
          </div>
        </div>
        <div className="pref">
          <span className="field-label">{w.margins}</span>
          <div className="segmented" role="group" aria-label={w.margins}>
            {(
              [
                [w.marginsNarrow, [12, 12, 12, 12]],
                [w.marginsNormal, [20, 20, 20, 20]],
                [w.marginsWide, [25, 35, 25, 35]],
              ] as [string, PageSetup["margins"]][]
            ).map(([label, m]) => (
              <button key={label} type="button" aria-pressed={same(m)} onClick={() => onSet({ margins: m })}>
                {label}
              </button>
            ))}
          </div>
          <div className="dc-sides">
            {sides.map((label, i) => (
              <label key={label}>
                {label}
                <input
                  type="number"
                  className="num-input"
                  min={0}
                  max={80}
                  value={setup.margins[i]}
                  onChange={(e) => onSet({ margins: setup.margins.map((v, k) => (k === i ? Math.max(0, Math.min(80, Number(e.target.value) || 0)) : v)) as PageSetup["margins"] })}
                />
              </label>
            ))}
          </div>
        </div>
        <label className="field">
          <span className="field-label">{w.header}</span>
          <input className="text-input" dir={setup.header ? "auto" : undefined} value={setup.header} onChange={(e) => onSet({ header: e.target.value })} />
        </label>
        <label className="field">
          <span className="field-label">{w.footer}</span>
          <input className="text-input" dir={setup.footer ? "auto" : undefined} value={setup.footer} onChange={(e) => onSet({ footer: e.target.value })} />
        </label>
        <div className="pref">
          <span className="field-label">{w.pageNumbers}</span>
          <div className="segmented" role="group" aria-label={w.pageNumbers}>
            {(["none", "center", "end"] as const).map((n) => (
              <button key={n} type="button" aria-pressed={setup.numbers === n} onClick={() => onSet({ numbers: n })}>
                {w.numberPlaces[n]}
              </button>
            ))}
          </div>
          {setup.numbers !== "none" && (
            <>
              <div className="segmented" role="group" aria-label={d.numberLook}>
                {(["plain", "total", "words", "full"] as const).map((k) => (
                  <button key={k} type="button" aria-pressed={(setup.numberText ?? "{n}") === d.numberTpl[k]} onClick={() => onSet({ numberText: d.numberTpl[k] })}>
                    {d.numberText[k]}
                  </button>
                ))}
              </div>
              <div className="segmented" role="group" aria-label={d.digits}>
                {(["n", "hindi", "roman"] as const).map((k) => (
                  <button key={k} type="button" aria-pressed={(setup.numberStyle ?? "n") === k} onClick={() => onSet({ numberStyle: k })}>
                    <bdi>{d.digitStyles[k]}</bdi>
                  </button>
                ))}
              </div>
              <label className="dc-custom">
                {d.startAt}
                <input type="number" className="num-input" min={1} max={9999} value={setup.startAt ?? 1} onChange={(e) => onSet({ startAt: Math.max(1, Math.min(9999, Math.floor(Number(e.target.value)) || 1)) })} />
              </label>
              <label className="check">
                <input type="checkbox" checked={!!setup.numbersTop} onChange={(e) => onSet({ numbersTop: e.target.checked })} />
                {d.numbersTop}
              </label>
            </>
          )}
          <label className="check">
            <input type="checkbox" checked={setup.skipFirst} onChange={(e) => onSet({ skipFirst: e.target.checked })} />
            {d.first}
          </label>
          {setup.skipFirst && field("firstHeader", d.firstHeader)}
          {setup.skipFirst && field("firstFooter", d.firstFooter)}
          <label className="check">
            <input type="checkbox" checked={!!setup.oddEven} onChange={(e) => onSet({ oddEven: e.target.checked })} />
            {d.oddEven}
          </label>
          {setup.oddEven && field("evenHeader", d.evenHeader)}
          {setup.oddEven && field("evenFooter", d.evenFooter)}
        </div>
        <div className="pref">
          <span className="field-label">{d.lineNumbers}</span>
          <div className="segmented" role="group" aria-label={d.lineNumbers}>
            {([null, "all", "page"] as const).map((k) => (
              <button key={String(k)} type="button" aria-pressed={(setup.lineNumbers ?? null) === k} onClick={() => onSet({ lineNumbers: k })}>
                {d.lineCounts[k ?? "none"]}
              </button>
            ))}
          </div>
        </div>
        <label className="field">
          <span className="field-label">{w.watermark}</span>
          <input className="text-input" dir={setup.watermark ? "auto" : undefined} value={setup.watermark} placeholder={w.watermarkHint} onChange={(e) => onSet({ watermark: e.target.value })} />
        </label>
        <div className="pref">
          <span className="field-label">{w.columns}</span>
          <div className="segmented" role="group" aria-label={w.columns}>
            {([1, 2, 3] as const).map((n) => (
              <button key={n} type="button" aria-pressed={setup.columns === n} onClick={() => onSet({ columns: n })}>
                {n}
              </button>
            ))}
          </div>
        </div>
        <div className="pref">
          <span className="field-label">{w.pageColor}</span>
          <ColorPick value={setup.color} none={w.white} onPick={(color) => onSet({ color })} />
        </div>
      </div>
      <p className="settings-hint">{pageless ? d.pagelessHint : w.setupHint}</p>
      <div className="w-actions">
        <button type="button" className="btn btn-ghost" onClick={() => onSet(pageless ? { width: "medium", color: null } : { ...DEFAULT_SETUP, firstHeader: "", firstFooter: "", oddEven: false, evenHeader: "", evenFooter: "", headAlign: "center", numberStyle: "n", numberText: "{n}", numbersTop: false, startAt: 1, lineNumbers: null })}>
          {w.reset}
        </button>
        <button type="button" className="btn btn-ghost" onClick={onDefault}>
          {d.setDefault}
        </button>
        <button type="button" className="btn btn-primary" onClick={onClose}>
          {w.done}
        </button>
      </div>
    </WSheet>
  );
}

export function Outline({ editor, onGo }: { editor: Editor; onGo(): void }) {
  const w = useW();
  const heads = headingsOf(editor.state.doc);
  const pos = editor.state.selection.from;
  const now = heads.reduce((a, h, i) => (h.pos <= pos ? i : a), -1);
  const least = Math.min(...heads.map((h) => h.level));
  if (!heads.length) return <p className="settings-hint">{w.outlineEmpty}</p>;
  return (
    <nav className="dc-outline" aria-label={w.outline}>
      {heads.map((h, i) => (
        <button
          key={h.pos}
          type="button"
          dir="auto"
          aria-current={i === now ? "location" : undefined}
          style={{ paddingInlineStart: `calc(var(--sp-2) + ${(h.level - least) * 0.9}rem)` }}
          onClick={() => {
            editor.chain().setTextSelection(h.pos + 1).run();
            (editor.view.nodeDOM(h.pos) as HTMLElement | null)?.scrollIntoView({ block: "start" });
            onGo();
          }}
        >
          {h.text}
        </button>
      ))}
    </nav>
  );
}

export function Comments({ editor, comments, onSet, onGo }: { editor: Editor; comments: Comment[]; onSet(c: Comment[]): void; onGo(): void }) {
  const w = useW();
  const d = useD();
  const edits = suggestionsOf(editor.state.doc);
  if (!comments.length && !edits.length) return <p className="settings-hint">{w.commentsEmpty}</p>;
  const go = (at: number) => {
    if (at < 0) return;
    editor.chain().setTextSelection(at + 1).scrollIntoView().run();
    onGo();
  };
  return (
    <ul className="dc-comments">
      {edits.map((s) => (
        <li key={s.id} onClick={(e) => !(e.target as HTMLElement).closest("button") && go(s.pos)}>
          <SuggestionCard editor={editor} s={s} />
        </li>
      ))}
      {[...comments]
        .sort((a, b) => Number(!!a.done) - Number(!!b.done) || b.at - a.at)
        .map((c) => (
          <li key={c.id} data-done={c.done ? "" : undefined} aria-label={c.done ? d.resolved : undefined}>
            <CommentCard editor={editor} comment={c} comments={comments} onSet={onSet} quote onGo={() => go(commentPos(editor, c.id))} />
          </li>
        ))}
    </ul>
  );
}

export function CountSheet({ show, all, part, pages, goal, live, onGoal, onLive, onClose }: { show: boolean; all: Counts; part: string; pages: number; goal: number; live: boolean; onGoal(n: number): void; onLive(on: boolean): void; onClose(): void }) {
  const t = useT();
  const w = useW();
  const n = (v: number) => new Intl.NumberFormat(t.locale).format(v);
  const sel = useMemo(() => countText(part), [part]);
  const rows: [string, string][] = [
    [w.countWords, n(all.words)],
    [w.countChars, n(all.chars)],
    [w.countNoSpace, n(all.charsNoSpace)],
    ...(pages ? ([[w.countPages, n(pages)]] as [string, string][]) : []),
    [w.countRead, w.minutes(readMinutes(all.words))],
    ...(part ? ([[w.countSelected, n(sel.words)]] as [string, string][]) : []),
  ];
  return (
    <WSheet show={show} title={w.wordCount} onClose={onClose}>
      <dl className="dc-count">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <label className="field">
        <span className="field-label">{w.goal}</span>
        <input type="number" className="text-input" min={0} max={1000000} value={goal || ""} placeholder="0" onChange={(e) => onGoal(Math.max(0, Math.floor(Number(e.target.value) || 0)))} />
      </label>
      <label className="check">
        <input type="checkbox" checked={live} onChange={(e) => onLive(e.target.checked)} />
        {w.countLive}
      </label>
    </WSheet>
  );
}

export type DocMenu = { id: string; title: string; items: MoreItem[] };
/** Every command of every menu, found by typing part of its name. On phones this is the menu. */
export function CommandSheet({ show, menus, onClose }: { show: boolean; menus: DocMenu[]; onClose(): void }) {
  const w = useW();
  const [q, setQ] = useState("");
  useEffect(() => {
    if (show) setQ("");
  }, [show]);
  const found = menus.map((m) => ({ ...m, items: m.items.filter((i) => !q.trim() || matchWords(q, i.label, m.title)) })).filter((m) => m.items.length);
  const run = (i: MoreItem) => {
    onClose();
    i.run();
  };
  return (
    <WSheet show={show} title={w.menus} onClose={onClose}>
      <form
        className="nt-searchbox"
        onSubmit={(e) => {
          e.preventDefault();
          if (q.trim() && found[0]) run(found[0].items[0]);
        }}
      >
        <Search size={ICON.sm} aria-hidden />
        <input dir={q ? "auto" : undefined} autoFocus={!/android/i.test(navigator.userAgent)} value={q} onChange={(e) => setQ(e.target.value)} placeholder={w.searchMenus} aria-label={w.searchMenus} />
      </form>
      <div className="dc-commands">
        {found.map((m) => (
          <section key={m.id}>
            <h3>{m.title}</h3>
            {m.items.map((i) => {
              const Icon = i.icon;
              return (
                <button key={i.label} type="button" className="more-item" onClick={() => run(i)}>
                  {Icon ? <Icon size={ICON.md} aria-hidden /> : <span className="more-icon-gap" aria-hidden />}
                  <span className="more-label">{i.label}</span>
                  {i.checked && <Check size={ICON.sm} className="more-check" aria-hidden />}
                  {i.keys && (
                    <kbd className="more-keys" dir="ltr">
                      {i.keys}
                    </kbd>
                  )}
                </button>
              );
            })}
          </section>
        ))}
        {!found.length && <p className="settings-hint">{w.noMatch}</p>}
      </div>
    </WSheet>
  );
}

/** Short forms of one's own ("slm" → "السلام عليكم"), and the two typing switches. */
export function TypingSheet({ show, mine, auto, quotes, onMine, onAuto, onQuotes, onClose }: { show: boolean; mine: Swap[]; auto: boolean; quotes: boolean; onMine(s: Swap[]): void; onAuto(on: boolean): void; onQuotes(on: boolean): void; onClose(): void }) {
  const w = useW();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  return (
    <WSheet show={show} title={w.typing} onClose={onClose}>
      <label className="check">
        <input type="checkbox" checked={auto} onChange={(e) => onAuto(e.target.checked)} />
        {w.typingAuto}
      </label>
      <label className="check">
        <input type="checkbox" checked={quotes} onChange={(e) => onQuotes(e.target.checked)} />
        {w.typingQuotes}
      </label>
      <h3 className="field-label">{w.shortForms}</h3>
      <ul className="dc-swaps">
        {mine.map((s) => (
          <li key={s.from}>
            <bdi>{s.from}</bdi> <span aria-hidden>←</span> <bdi className="w-grow">{s.to}</bdi>
            <button type="button" className="icon-btn icon-btn-sm" onClick={() => onMine(mine.filter((x) => x !== s))} aria-label={`${w.remove}: ${s.from}`} title={w.remove}>
              <Trash2 size={ICON.sm} />
            </button>
          </li>
        ))}
      </ul>
      <form
        className="dc-swapform"
        onSubmit={(e) => {
          e.preventDefault();
          const f = from.trim();
          if (!f || !to.trim()) return;
          onMine([{ from: f, to: to.trim() }, ...mine.filter((x) => x.from !== f)].slice(0, 200));
          setFrom("");
          setTo("");
        }}
      >
        <input className="text-input" dir={from ? "auto" : undefined} value={from} onChange={(e) => setFrom(e.target.value)} placeholder={w.shortFrom} aria-label={w.shortFrom} />
        <input className="text-input" dir={to ? "auto" : undefined} value={to} onChange={(e) => setTo(e.target.value)} placeholder={w.shortTo} aria-label={w.shortTo} />
        <button className="btn btn-sm btn-ghost" disabled={!from.trim() || !to.trim()}>
          {w.add}
        </button>
      </form>
    </WSheet>
  );
}
