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
  return (
    <div className="doc-tabs" role="tablist" aria-label={t.docTabs} ref={strip}>
      {tabs.map((tab) => {
        const on = tab.key === active;
        return (
          <div key={tab.key} className={on ? "doc-tab on" : "doc-tab"}>
            <button role="tab" aria-selected={on} className="doc-tab-name" title={tab.name} onClick={() => !on && onPick(tab)}>
              <FileName name={tab.name} />
            </button>
            <button className="doc-tab-close" onClick={() => onClose(tab)} aria-label={t.docTabClose(tab.name)} title={t.docTabClose(tab.name)}>
              <X size={ICON.sm} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
