import { Fragment, useEffect, useRef } from "react";
import { Check, type LucideIcon } from "lucide-react";
import { useT } from "../i18n";
import { ICON } from "../shell/icons";

/** `group`: items of one group sit together, a line between groups. `keys`: its shortcut, shown at the end (desktop). */
export type MoreItem = { label: string; icon: LucideIcon; run(): void; group?: number; keys?: string; checked?: boolean };

/**
 * A menu of the reader bar (the ⋯ actions, the View choices): a list of rows (icon, label, shortcut)
 * in groups, as menus are everywhere else. On phones it rises from the bottom as a sheet.
 * `label` names it for screen readers (the ⋯ menu's by default); items with `checked` are choices,
 * ticked when on. `sheet`: a sheet from the bottom on every screen (a row's menu).
 */
export default function MoreMenu({ items, onClose, label, sheet }: { items: MoreItem[]; onClose(): void; label?: string; sheet?: boolean }) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);

  // Focus the first item; Escape or a tap outside closes the menu.
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>(".more-item")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const onItemsKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const all = [...(ref.current?.querySelectorAll<HTMLElement>(".more-item") ?? [])];
    const i = all.indexOf(document.activeElement as HTMLElement);
    all[(i + (e.key === "ArrowDown" ? 1 : all.length - 1)) % all.length]?.focus();
    e.preventDefault();
  };

  return (
    <>
      <div className="tone-scrim" onClick={onClose} />
      <div ref={ref} className={`tone-menu more-menu${sheet ? " more-sheet" : ""}`} role="menu" aria-label={label ?? t.moreActions} onKeyDown={onItemsKey}>
        {items.map(({ label, icon: Icon, run, group, keys, checked }, i) => (
          <Fragment key={label}>
            {i > 0 && group !== items[i - 1].group && <div className="more-sep" role="separator" />}
            <button
              role={checked === undefined ? "menuitem" : "menuitemradio"}
              aria-checked={checked}
              className="more-item"
              onClick={() => {
                onClose();
                run();
              }}
            >
              <Icon size={ICON.md} aria-hidden />
              <span className="more-label">{label}</span>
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
