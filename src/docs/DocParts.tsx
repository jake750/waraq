// Pieces of the document editor: popovers, colour and table pickers, the ruler, page setup, the
// outline and comments, word count, and the search over every menu.

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import type { Editor } from "@tiptap/react";
import { Check, Pencil, Search, Trash2, Undo2 } from "lucide-react";
import { useT } from "../i18n";
import type { MoreItem } from "../reader/MoreMenu";
import { BACK_DIALOG, useBack } from "../shell/back";
import { ICON } from "../shell/icons";
import { matchWords } from "../text/fold";
import { onRovingKey } from "../ui/roving";
import { countText, type Counts } from "../write/engine";
import { DEFAULT_SETUP, type PageSetup } from "../write/export";
import { headingsOf } from "../write/nodes";
import { useW } from "../write/strings";
import WSheet from "../write/WSheet";
import { PX_MM, readMinutes, type Comment, type Swap } from "./docs";
import { pageBox } from "./pages";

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

/** The page's width in centimetres, with the side margins to drag. */
export function Ruler({ setup, zoom, onMargins }: { setup: PageSetup; zoom: number; onMargins(left: number, right: number): void }) {
  const w = useW();
  const box = pageBox(setup);
  const [live, setLive] = useState<[number, number] | null>(null);
  const [left, right] = live ?? [setup.margins[3], setup.margins[1]];
  const mm = box.w / PX_MM;
  const px = (v: number) => v * PX_MM * zoom;
  const handle = (side: 0 | 1) => {
    const now = side ? right : left;
    const set = (v: number) => Math.max(0, Math.min(80, mm - 40 - (side ? left : right), Math.round(v)));
    return {
      role: "slider",
      tabIndex: 0,
      "aria-label": side ? w.marginRight : w.marginLeft,
      "aria-valuenow": now,
      "aria-valuemin": 0,
      "aria-valuemax": 80,
      "aria-valuetext": `${now} mm`,
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        setLive([left, right]);
      },
      onPointerMove: (e: PointerEvent<HTMLElement>) => {
        if (!live) return;
        const r = e.currentTarget.parentElement!.getBoundingClientRect();
        const v = set((side ? r.right - e.clientX : e.clientX - r.left) / (PX_MM * zoom));
        setLive(side ? [left, v] : [v, right]);
      },
      onPointerUp: () => {
        if (live) onMargins(live[0], live[1]);
        setLive(null);
      },
      onKeyDown: (e: React.KeyboardEvent) => {
        const d = { ArrowLeft: side ? 1 : -1, ArrowRight: side ? -1 : 1 }[e.key];
        if (!d) return;
        e.preventDefault();
        const v = set(now + d);
        onMargins(side ? left : v, side ? v : right);
      },
    };
  };
  return (
    <div className="dc-ruler" dir="ltr" style={{ width: box.w * zoom }}>
      <i style={{ left: px(left), right: px(right) }} />
      {Array.from({ length: Math.floor(mm / 10) }, (_, i) => (
        <span key={i} style={{ left: px((i + 1) * 10) }}>
          {i + 1}
        </span>
      ))}
      <b {...handle(0)} style={{ left: px(left) }} />
      <b {...handle(1)} style={{ right: px(right) }} />
    </div>
  );
}

export function SetupSheet({ show, setup, onSet, onClose }: { show: boolean; setup: PageSetup; onSet(p: Partial<PageSetup>): void; onClose(): void }) {
  const w = useW();
  const same = (m: number[]) => m.every((v, i) => v === setup.margins[i]);
  const sides = [w.marginTop, w.marginRight, w.marginBottom, w.marginLeft];
  return (
    <WSheet show={show} title={w.pageSetup} onClose={onClose} wide>
      <div className="dc-setup">
        <label className="field">
          <span className="field-label">{w.paperSize}</span>
          <select className="text-input" value={setup.size} onChange={(e) => onSet({ size: e.target.value as PageSetup["size"] })}>
            {(["A4", "Letter", "A5", "Legal"] as const).map((s) => (
              <option key={s} value={s}>
                {w.sizes[s]}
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
          <label className="check">
            <input type="checkbox" checked={setup.skipFirst} onChange={(e) => onSet({ skipFirst: e.target.checked })} />
            {w.skipFirst}
          </label>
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
      <p className="settings-hint">{w.setupHint}</p>
      <div className="w-actions">
        <button type="button" className="btn btn-ghost" onClick={() => onSet({ ...DEFAULT_SETUP })}>
          {w.reset}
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

export function Comments({ editor, comments, onSet, onEdit, onGo }: { editor: Editor; comments: Comment[]; onSet(c: Comment[]): void; onEdit(c: Comment): void; onGo(): void }) {
  const t = useT();
  const w = useW();
  if (!comments.length) return <p className="settings-hint">{w.commentsEmpty}</p>;
  const go = (id: string) => {
    let at = -1;
    editor.state.doc.descendants((n, pos) => {
      if (at < 0 && n.marks.some((m) => m.type.name === "comment" && m.attrs.id === id)) at = pos;
    });
    if (at < 0) return;
    editor.chain().setTextSelection(at + 1).scrollIntoView().run();
    onGo();
  };
  const btn = (label: string, Icon: typeof Check, run: () => void) => (
    <button type="button" className="icon-btn icon-btn-sm" onClick={run} aria-label={label} title={label}>
      <Icon size={ICON.sm} />
    </button>
  );
  return (
    <ul className="dc-comments">
      {[...comments].sort((a, b) => Number(!!a.done) - Number(!!b.done) || b.at - a.at).map((c) => (
        <li key={c.id} data-done={c.done ? "" : undefined}>
          <button type="button" className="dc-quote" dir="auto" onClick={() => go(c.id)}>
            {c.quote}
          </button>
          <p dir="auto">{c.text}</p>
          <footer>
            <time>{new Intl.DateTimeFormat(t.locale, { dateStyle: "medium" }).format(c.at)}</time>
            <span className="w-grow" />
            {btn(c.done ? w.commentReopen : w.commentDone, c.done ? Undo2 : Check, () => onSet(comments.map((x) => (x.id === c.id ? { ...x, done: !x.done } : x))))}
            {btn(w.commentEdit, Pencil, () => onEdit(c))}
            {btn(w.remove, Trash2, () => {
              editor.commands.unsetComment(c.id);
              onSet(comments.filter((x) => x.id !== c.id));
            })}
          </footer>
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
        <button className="btn btn-sm" disabled={!from.trim() || !to.trim()}>
          {w.add}
        </button>
      </form>
    </WSheet>
  );
}
