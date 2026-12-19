// The paper behind the text: a sheet for every page, with what is written in its margins, and the
// place to write it (double-click).

import { useEffect, useRef } from "react";
import { AlignCenter, AlignLeft, AlignRight, X } from "lucide-react";
import { useT } from "../i18n";
import { ICON } from "../shell/icons";
import type { PageSetup } from "../write/export";
import { fieldOf, marginTexts, whichOf } from "../write/margins";
import { useW } from "../write/strings";
import { DESK, pageBox } from "./pages";
import { useD } from "./words";

export type MarginAt = { page: number; kind: "header" | "footer" };
/** Which margin of which page a height on the sheet (at 100 %) is in, if any. */
export function marginAt(setup: PageSetup, pages: number, y: number): MarginAt | null {
  const box = pageBox(setup);
  const page = Math.floor(y / (box.h + DESK)) + 1;
  const at = y - (page - 1) * (box.h + DESK);
  if (page < 1 || page > pages || at > box.h) return null;
  return at < box.top ? { page, kind: "header" } : at > box.h - box.bottom ? { page, kind: "footer" } : null;
}

export function PageSheets({ setup, pages, edit }: { setup: PageSetup; pages: number; edit: MarginAt | null }) {
  const box = pageBox(setup);
  return (
    <div className="dc-papers" aria-hidden>
      {Array.from({ length: pages }, (_, i) => (
        <div key={i} className="dc-paper" style={{ top: i * (box.h + DESK), height: box.h }}>
          {marginTexts(setup, i + 1, pages)
            .filter((m) => !(edit && edit.page === i + 1 && edit.kind === m.kind))
            .map((m) => (
              <span key={m.kind} className="dc-margin" dir="auto" data-side={m.side} style={m.top ? { top: 0, height: box.top } : { bottom: 0, height: box.bottom }}>
                <span>{m.text}</span>
              </span>
            ))}
        </div>
      ))}
    </div>
  );
}

/** Writing the header or the footer where it is. */
export function MarginEditor({ setup, at, onSet, onClose }: { setup: PageSetup; at: MarginAt; onSet(p: Partial<PageSetup>): void; onClose(): void }) {
  const t = useT();
  const w = useW();
  const d = useD();
  const box = pageBox(setup);
  const area = useRef<HTMLTextAreaElement>(null);
  const which = whichOf(setup, at.page);
  const field = fieldOf(which, at.kind);
  const value = String(setup[field] ?? "");
  const top = at.kind === "header";
  useEffect(() => {
    area.current?.focus();
  }, [field]);
  const label = which === "first" ? (top ? d.firstHeader : d.firstFooter) : which === "even" ? (top ? d.evenHeader : d.evenFooter) : top ? w.header : w.footer;
  const align = setup.headAlign ?? "center";
  const tall = top ? box.top : box.bottom;
  return (
    <div
      className="dc-marginedit"
      data-top={top || undefined}
      style={{ top: (at.page - 1) * (box.h + DESK) + (top ? 0 : box.h - box.bottom), height: tall, ["--pl" as string]: `${box.left}px`, ["--pr" as string]: `${box.right}px` }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") onClose();
      }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <textarea ref={area} rows={Math.max(1, value.split("\n").length)} dir={value ? "auto" : undefined} value={value} placeholder={label} aria-label={label} style={{ textAlign: align }} onChange={(e) => onSet({ [field]: e.target.value.split("\n").slice(0, 3).join("\n") })} />
      <div className="dc-marginbar">
        <strong>{label}</strong>
        {(
          [
            ["start", AlignLeft],
            ["center", AlignCenter],
            ["end", AlignRight],
          ] as const
        ).map(([a, Icon]) => (
          <button key={a} type="button" className="icon-btn icon-btn-sm" aria-pressed={align === a} onClick={() => onSet({ headAlign: a })} aria-label={d.headAlign[a]} title={d.headAlign[a]}>
            <Icon size={ICON.sm} className="flip-rtl" />
          </button>
        ))}
        <label className="check">
          <input type="checkbox" checked={setup.skipFirst} onChange={(e) => onSet({ skipFirst: e.target.checked })} />
          {d.first}
        </label>
        <label className="check">
          <input type="checkbox" checked={!!setup.oddEven} onChange={(e) => onSet({ oddEven: e.target.checked })} />
          {d.oddEven}
        </label>
        <label className="check">
          <input type="checkbox" checked={setup.numbers !== "none" && !!setup.numbersTop === top} onChange={(e) => onSet(e.target.checked ? { numbers: setup.numbers === "none" ? "center" : setup.numbers, numbersTop: top } : { numbers: "none" })} />
          {w.pageNumbers}
        </label>
        <button type="button" className="icon-btn icon-btn-sm" onClick={onClose} aria-label={t.close} title={t.close}>
          <X size={ICON.sm} />
        </button>
      </div>
    </div>
  );
}
