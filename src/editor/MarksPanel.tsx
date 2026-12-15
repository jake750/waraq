import { useState } from "react";
import { Trash2 } from "lucide-react";
import { useT, type Strings } from "../i18n";
import type { Mark } from "./marks";
import { ICON } from "../shell/icons";

type Props = { marks: Mark[]; selected: string | null; onPick(m: Mark): void; onDelete(id: string): void; onClose(): void };

/** The words a mark carries, if any: a note's or text box's text, the text under a highlight. */
export function markExcerpt(m: Mark, max = 80): string {
  const s = (m.kind === "note" || m.kind === "text" ? m.text : m.kind === "highlight" || m.kind === "underline" || m.kind === "strike" || m.kind === "squiggly" ? (m.text ?? "") : "").replace(/\s+/g, " ").trim();
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
}

/** A mark's kind as the list names it: a cloud and an insert mark read apart from a box and a note. */
export function kindLabel(t: Strings, m: Mark): string {
  if (m.kind === "rect" && m.cloud) return t.edCloudKind;
  if (m.kind === "note" && m.caret) return t.edCaretKind;
  return t.edKinds[m.kind];
}

export type MarkOrder = "page" | "new";

/** The marks the list shows: one kind (by its label) or all, by page or newest first. */
export function listMarks(t: Strings, marks: Mark[], kind: string | null, order: MarkOrder): Mark[] {
  const shown = kind ? marks.filter((m) => kindLabel(t, m) === kind) : marks;
  return order === "new" ? [...shown].reverse() : [...shown].sort((a, b) => a.page - b.page);
}

/** Everything added to the document, page by page (a bottom sheet on phones), to find, select or delete it. */
export default function MarksPanel({ marks, selected, onPick, onDelete, onClose }: Props) {
  const t = useT();
  const [kind, setKind] = useState<string | null>(null);
  const [order, setOrder] = useState<MarkOrder>("page");
  const kinds = [...new Set(marks.map((m) => kindLabel(t, m)))];
  const sorted = listMarks(t, marks, kind && kinds.includes(kind) ? kind : null, order);
  return (
    <aside className="ed-forms" aria-label={t.edMarks}>
      <div className="sheet-handle phone-only" />
      <header className="ed-forms-head">
        <h2>{t.edMarks}</h2>
        <button className="btn btn-ghost btn-sm" onClick={onClose}>
          {t.edDone}
        </button>
      </header>
      <div className="ed-forms-body">
        {!marks.length && <p className="ed-muted">{t.edMarksEmpty}</p>}
        {marks.length > 1 && (
          <div className="ed-marks-tools">
            <label>
              <span className="ed-muted">{t.edMarksFilter}</span>
              <select value={kind ?? ""} onChange={(e) => setKind(e.target.value || null)}>
                <option value="">{t.edMarksAll}</option>
                {kinds.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="ed-muted">{t.edMarksSort}</span>
              <select value={order} onChange={(e) => setOrder(e.target.value as MarkOrder)}>
                <option value="page">{t.edMarksSortPage}</option>
                <option value="new">{t.edMarksSortNew}</option>
              </select>
            </label>
          </div>
        )}
        <ul className="ed-marks">
          {sorted.map((m) => {
            const ex = markExcerpt(m);
            return (
              <li key={m.id} aria-current={m.id === selected ? "true" : undefined}>
                <button className="ed-mark-row" onClick={() => onPick(m)}>
                  <span className="ed-mark-dot" style={{ background: "color" in m ? `rgb(${m.color.map((v) => Math.round(v * 255)).join(",")})` : "var(--stroke-strong)" }} />
                  <span className="ed-mark-text">
                    <span>{kindLabel(t, m)}</span>
                    {ex && (
                      <span className="ed-muted" dir="auto">
                        {ex}
                      </span>
                    )}
                  </span>
                  <span className="ed-mark-page">{t.edPage(m.page + 1)}</span>
                </button>
                <button className="icon-btn danger" onClick={() => onDelete(m.id)} title={t.edDelete} aria-label={t.edDelete}>
                  <Trash2 size={ICON.sm} />
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </aside>
  );
}
