// The paper behind the text: a sheet for every page, with what is written in its margins, and the
// place to write it (double-click).

import { useEffect, useRef } from "react";
import { AlignCenter, AlignLeft, AlignRight, X } from "lucide-react";
import { useT } from "../i18n";
import { ICON } from "../shell/icons";
import type { PageSetup } from "../write/export";
import { fieldOf, marginTexts, whichOf } from "../write/margins";
import { useW } from "../write/strings";
import { pageBox, papersOf, type Laid } from "./pages";
import { useD } from "./words";

export type MarginAt = { page: number; kind: "header" | "footer" };
/** Which margin of which page a height on the sheet (at 100 %) is in, if any. */
export function marginAt(setup: PageSetup, papers: boolean[], y: number): MarginAt | null {
  const box = pageBox(setup);
  const all = papersOf(setup, papers);
  const page = all.findIndex((p) => y >= p.top && y <= p.top + p.h) + 1;
  if (!page) return null;
  const { top, h } = all[page - 1];
  return y - top < box.top ? { page, kind: "header" } : y - top > h - box.bottom ? { page, kind: "footer" } : null;
}

/** `numbersEnd`: the lines are numbered on the right, where this text's lines start. */
export function PageSheets({ setup, laid, edit, numbersEnd }: { setup: PageSetup; laid: Laid; edit: MarginAt | null; numbersEnd: boolean }) {
  const box = pageBox(setup);
  const papers = papersOf(setup, laid.papers);
  const pages = papers.length;
  let at = 0;
  return (
    <div className="dc-papers" aria-hidden>
      {papers.map((p, i) => (
        <div key={i} className="dc-paper" style={{ top: p.top, height: p.h, width: p.w, left: (box.w - p.w) / 2 }}>
          {marginTexts(setup, i + 1, pages)
            .filter((m) => !(edit && edit.page === i + 1 && edit.kind === m.kind))
            .map((m) => (
              <span key={m.kind} className="dc-margin" dir="auto" data-side={m.side} style={m.top ? { top: 0, height: box.top } : { bottom: 0, height: box.bottom }}>
                <span>{m.text}</span>
              </span>
            ))}
        </div>
      ))}
      {setup.lineNumbers &&
        laid.lines.map(([y, n], i) => {
          while (at < pages - 1 && y > papers[at].top + papers[at].h) at++;
          const over = (papers[at].w - box.w) / 2;
          return (
            <span key={i} className="dc-line" style={{ top: y, ...(numbersEnd ? { left: `calc(100% + ${over - box.right}px + 4mm)` } : { right: `calc(100% + ${over - box.left}px + 4mm)` }) }}>
              {n}
            </span>
          );
        })}
    </div>
  );
}

/** Writing the header or the footer where it is. */
export function MarginEditor({ setup, papers, at, onSet, onClose }: { setup: PageSetup; papers: boolean[]; at: MarginAt; onSet(p: Partial<PageSetup>): void; onClose(): void }) {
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
  const paper = papersOf(setup, papers)[at.page - 1];
  return (
    <div
      className="dc-marginedit"
      data-top={top || undefined}
      style={{ top: paper.top + (top ? 0 : paper.h - box.bottom), height: tall, width: paper.w, left: (box.w - paper.w) / 2, right: "auto", ["--pl" as string]: `${box.left}px`, ["--pr" as string]: `${box.right}px` }}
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
