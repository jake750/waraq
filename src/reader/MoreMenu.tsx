import { useEffect, useRef } from "react";
import type { LucideIcon } from "lucide-react";
import { useT } from "../i18n";
import { ICON } from "../shell/icons";

export type MoreItem = { label: string; icon: LucideIcon; run(): void };

/** Phones: the reader bar's less used actions (full screen, share, convert) under one ⋯ button. */
export default function MoreMenu({ items, onClose }: { items: MoreItem[]; onClose(): void }) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);

  // Focus the first item; Escape or a tap outside closes the menu.
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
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
    const all = [...(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const i = all.indexOf(document.activeElement as HTMLElement);
    all[(i + (e.key === "ArrowDown" ? 1 : all.length - 1)) % all.length]?.focus();
    e.preventDefault();
  };

  return (
    <>
      <div className="tone-scrim" onClick={onClose} />
      <div ref={ref} className="tone-menu more-menu" role="menu" aria-label={t.moreActions} onKeyDown={onItemsKey}>
        {items.map(({ label, icon: Icon, run }) => (
          <button
            key={label}
            role="menuitem"
            className="tone-item"
            onClick={() => {
              onClose();
              run();
            }}
          >
            <Icon size={ICON.md} aria-hidden />
            <span>{label}</span>
          </button>
        ))}
      </div>
    </>
  );
}
