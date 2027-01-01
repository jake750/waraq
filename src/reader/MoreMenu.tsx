import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { BACK_DIALOG, useBack } from "../shell/back";
import { Check, type LucideIcon } from "lucide-react";
import { useT } from "../i18n";
import { ICON } from "../shell/icons";
import { useSheetDrag } from "../ui/useSheetDrag";
import { typeahead } from "./typeahead";

/** `group`: items of one group sit together, a line between groups. `keys`: its shortcut, shown at the end (desktop). */
/** A row: its words, an icon (optional: a list of values such as zoom steps reads better without), and what it does. */
/** `toggle`: a `checked` item that switches on and off by itself (a checkbox), not one of a group of choices. */
export type MoreItem = { label: string; icon?: LucideIcon; run(): void; group?: number; keys?: string; checked?: boolean; toggle?: boolean; /** How its words are drawn (a typeface in its own letters). */ look?: React.CSSProperties; /** Words shown at the row's end in the same look. */ sample?: string };

/**
 * A menu of the reader bar (the ⋯ actions, the View choices): a list of rows (icon, label, shortcut)
 * in groups, as menus are everywhere else. On phones it rises from the bottom as a sheet.
 * `label` names it for screen readers (the ⋯ menu's by default); items with `checked` are choices,
 * ticked when on. `sheet`: a sheet from the bottom on every screen (a row's menu).
 */
export default function MoreMenu({
  items,
  onClose,
  label,
  sheet,
  title,
  at,
}: {
  items: MoreItem[];
  onClose(): void;
  label?: string;
  sheet?: boolean;
  /** Shown at the top of the sheet (the file a menu acts on). */
  title?: string;
  /** A context menu: opens at this point on screen (kept inside the window), not under a button. */
  at?: { x: number; y: number } | null;
}) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const drag = useSheetDrag(onClose);

  // The window's height changes under an open menu: the tablet turns, or its keyboard goes away.
  const [room, setRoom] = useState(0);
  useEffect(() => {
    const on = () => setRoom(innerWidth * 10_000 + innerHeight);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);

  // At a point: it opens toward the reading direction and flips back where the window ends.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!at || !el) return;
    el.style.maxBlockSize = "";
    // Its laid-out size: the box on screen is still growing while the menu opens.
    const r = { width: el.offsetWidth, height: el.offsetHeight };
    const rtl = getComputedStyle(el).direction === "rtl";
    const M = 8;
    let left = rtl ? at.x - r.width : at.x;
    if (left + r.width > innerWidth - M) left = at.x - r.width;
    if (left < M) left = Math.min(at.x, innerWidth - M - r.width);
    let top = at.y;
    if (top + r.height > innerHeight - M) {
      const below = innerHeight - M - at.y;
      // Too long for either side (a list of typefaces): it stays where it opened, and scrolls.
      if (r.height > at.y - M && below > 240) el.style.maxBlockSize = `${below}px`;
      else top = Math.max(M, at.y - r.height);
    }
    el.style.left = `${Math.max(M, left)}px`;
    el.style.top = `${top}px`;
  }, [at, room]);

  // Under (or over) a button: no longer than the room there, and it scrolls. A tablet held sideways with
  // its keyboard open leaves a long menu's last rows off the screen otherwise.
  useLayoutEffect(() => {
    const el = ref.current;
    const from = el?.offsetParent?.getBoundingClientRect();
    if (at || !el) return;
    el.style.maxBlockSize = "";
    if (!from || getComputedStyle(el).position !== "absolute") return;
    const top = from.top + el.offsetTop;
    const space = el.offsetTop < 0 ? top + el.offsetHeight - 8 : innerHeight - 8 - top;
    if (el.offsetHeight > space && space > 120) el.style.maxBlockSize = `${space}px`;
  }, [at, room]);

  // Android's back button closes the menu before anything under it.
  useBack(true, onClose, BACK_DIALOG);

  // Focus the chosen item (or the first); Escape or a tap outside closes the menu.
  useEffect(() => {
    const el = ref.current;
    const row = el?.querySelector<HTMLElement>('.more-item[aria-checked="true"]') ?? el?.querySelector<HTMLElement>(".more-item");
    // Scrolled here only as far as the row needs: the browser would scroll the menu's title away.
    row?.focus({ preventScroll: true });
    if (el && row) el.scrollTop = Math.max(0, row.offsetTop + row.offsetHeight + 8 - el.clientHeight);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  // Up/Down step through the rows, Home/End go to the ends, and a letter jumps to the next row
  // that starts with it (as in any system menu).
  const onItemsKey = (e: React.KeyboardEvent) => {
    const all = [...(ref.current?.querySelectorAll<HTMLElement>(".more-item") ?? [])];
    const i = all.indexOf(document.activeElement as HTMLElement);
    let to = -1;
    if (e.key === "ArrowDown") to = (i + 1) % all.length;
    else if (e.key === "ArrowUp") to = (i + all.length - 1) % all.length;
    else if (e.key === "Home") to = 0;
    else if (e.key === "End") to = all.length - 1;
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && e.key !== " ") to = typeahead(items.map((x) => x.label), i, e.key);
    if (to < 0) return;
    all[to]?.focus();
    e.preventDefault();
  };

  return (
    <>
      <div className="tone-scrim" onClick={onClose} />
      <div ref={ref} className={`tone-menu more-menu${sheet ? " more-sheet" : at ? " more-at" : ""}`} role="menu" aria-label={label ?? t.moreActions} onKeyDown={onItemsKey}>
        {/* Drag down to close, where the menu is a bottom sheet (phones). */}
        <div className="more-handle" aria-hidden {...drag} />
        {title && (
          <p className="more-title" dir="auto">
            {title}
          </p>
        )}
        {items.map(({ label, icon: Icon, run, group, keys, checked, toggle, look, sample }, i) => (
          <Fragment key={label}>
            {i > 0 && group !== items[i - 1].group && <div className="more-sep" role="separator" />}
            <button
              role={checked === undefined ? "menuitem" : toggle ? "menuitemcheckbox" : "menuitemradio"}
              aria-checked={checked}
              className="more-item"
              onClick={() => {
                onClose();
                run();
              }}
            >
              {Icon ? <Icon size={ICON.md} aria-hidden /> : <span className="more-icon-gap" aria-hidden />}
              <span className="more-label" style={look}>{label}</span>
              {sample && (
                <span className="more-sample" style={look} lang="ar" dir="rtl" aria-hidden>
                  {sample}
                </span>
              )}
              {checked && <Check size={ICON.sm} className="more-check" aria-hidden />}
              {keys && (
                <kbd className="more-keys" dir="ltr">
                  {keys}
                </kbd>
              )}
            </button>
          </Fragment>
        ))}
      </div>
    </>
  );
}
