import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { useT } from "../i18n";
import { ICON } from "../shell/icons";
import FileName from "../ui/FileName";
import type { Tab } from "../files/tabs";

/** The files opened this session, as tabs over the reader. */
export default function DocTabs({ tabs, active, onPick, onClose }: { tabs: Tab[]; active: string; onPick(tab: Tab): void; onClose(tab: Tab): void }) {
  const t = useT();
  const strip = useRef<HTMLDivElement>(null);
  // The tab shown stays in sight when there are more than fit.
  useEffect(() => {
    strip.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [active, tabs.length]);
  // Arrow keys move along the tabs (in reading order), Home/End to the ends; Delete closes one.
  const onKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const i = tabs.findIndex((x) => x.key === active);
    if (e.key === "Delete") {
      e.preventDefault();
      if (i >= 0) onClose(tabs[i]);
      return;
    }
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const fwd = (e.key === "ArrowRight") !== (document.documentElement.dir === "rtl");
    const next = e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : (i + (fwd ? 1 : -1) + tabs.length) % tabs.length;
    if (next !== i) onPick(tabs[next]);
  };
  // Focus follows the shown tab after a switch from the keyboard.
  useEffect(() => {
    if (strip.current?.contains(document.activeElement))
      strip.current.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
  }, [active]);
  return (
    <div className="doc-tabs" role="tablist" aria-label={t.docTabs} ref={strip} onKeyDown={onKey}>
      {tabs.map((tab) => {
        const on = tab.key === active;
        return (
          <div
            key={tab.key}
            className={on ? "doc-tab on" : "doc-tab"}
            // The middle button closes a tab, as in a browser.
            onAuxClick={(e) => {
              if (e.button !== 1) return;
              e.preventDefault();
              onClose(tab);
            }}
          >
            <button role="tab" aria-selected={on} tabIndex={on ? 0 : -1} aria-keyshortcuts="Delete" className="doc-tab-name" title={tab.name} onClick={() => !on && onPick(tab)}>
              <FileName name={tab.name} />
            </button>
            <button className="doc-tab-close" tabIndex={-1} onClick={() => onClose(tab)} aria-label={t.docTabClose(tab.name)} title={t.docTabClose(tab.name)}>
              <X size={ICON.sm} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
