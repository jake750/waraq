import { useEffect, useRef, useState } from "react";
import { ClipboardCopy, Download, FileText, Search, Trash2, Upload } from "lucide-react";
import { matchWords } from "../text/fold";
import { onRovingKey } from "../ui/roving";

/** A search box shows once there are this many marks. */
const SEARCH_FROM = 10;
import { useT, type Strings } from "../i18n";
import type { Mark } from "./marks";
import { ICON } from "../shell/icons";

type Props = {
  marks: Mark[];
  selected: string | null;
  onPick(m: Mark): void;
  onDelete(id: string): void;
  onClose(): void;
  /** Comments out to XFDF, in from it, and a printable summary. */
  onExport?(): void;
  onImport?(xml: string): void;
  onSummary?(): void;
  /** Deletes the marks the list shows (when it is filtered); the editor's Undo brings them back. */
  onDeleteMany?(ids: string[]): void;
  /** Copies the list as text. */
  onCopy?(text: string): void;
};

/** The marks as text, one a line: "Page 3 · Highlight · the words". */
export const marksText = (t: Strings, list: Mark[]): string =>
  list.map((m) => [t.edPage(m.page + 1), kindLabel(t, m), markExcerpt(m, 400)].filter(Boolean).join(" · ")).join("\n");

/** The words a mark carries, if any: a note's or text box's text, the text under a highlight. */
export function markExcerpt(m: Mark, max = 80): string {
  const s = (m.kind === "note" ? m.text || m.file?.name || "" : m.kind === "text" ? m.text : m.kind === "highlight" || m.kind === "underline" || m.kind === "strike" || m.kind === "squiggly" ? (m.text ?? "") : "").replace(/\s+/g, " ").trim();
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
}

/** A mark's kind as the list names it: a cloud and an insert mark read apart from a box and a note. */
export function kindLabel(t: Strings, m: Mark): string {
  if (m.kind === "rect" && m.cloud) return t.edCloudKind;
  if (m.kind === "rect" && m.link) return t.edLink;
  if (m.kind === "rect" && m.field) return t.edFieldKinds[m.field.kind];
  if (m.kind === "ink" && m.poly) return m.measure ? t.edMeasure : m.poly === "closed" ? t.edPolygon : t.edPolyline;
  if (m.kind === "note" && m.caret) return t.edCaretKind;
  if (m.kind === "note" && m.file) return t.edAttachKind;
  return t.edKinds[m.kind];
}

export type MarkOrder = "page" | "new";

/** How many marks of each kind (by label), in the order the kinds first appear. */
export function kindCounts(t: Strings, marks: Mark[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const m of marks) counts.set(kindLabel(t, m), (counts.get(kindLabel(t, m)) ?? 0) + 1);
  return [...counts];
}

/** The marks the list shows: one kind (by its label) or all, matching `query` (forgiving), by page or newest first. */
export function listMarks(t: Strings, marks: Mark[], kind: string | null, order: MarkOrder, query = ""): Mark[] {
  const shown = marks.filter((m) => (!kind || kindLabel(t, m) === kind) && (!query.trim() || matchWords(query, kindLabel(t, m), markExcerpt(m, 400))));
  return order === "new" ? [...shown].reverse() : [...shown].sort((a, b) => a.page - b.page);
}

/** Everything added to the document, page by page (a bottom sheet on phones), to find, select or delete it. */
export default function MarksPanel({ marks, selected, onPick, onDelete, onClose, onExport, onImport, onSummary, onDeleteMany, onCopy }: Props) {
  const t = useT();
  const file = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<string | null>(null);
  const [order, setOrder] = useState<MarkOrder>("page");
  const [query, setQuery] = useState("");
  const counts = kindCounts(t, marks);
  const kinds = counts.map(([k]) => k);
  const sorted = listMarks(t, marks, kind && kinds.includes(kind) ? kind : null, order, query);
  // The selected mark (picked on the page, perhaps) stays in sight in the list.
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    list.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest" });
  }, [selected]);
  return (
    <aside className="ed-forms" aria-label={t.edMarks}>
      <div className="sheet-handle phone-only" />
      <header className="ed-forms-head">
        <h2>{t.edMarks}</h2>
        <span className="ed-forms-acts">
          {onImport && (
            <>
              <input ref={file} type="file" accept=".xfdf,.xml,application/vnd.adobe.xfdf,text/xml" hidden onChange={(e) => e.target.files?.[0]?.text().then(onImport).finally(() => (e.target.value = ""))} />
              <button className="icon-btn" onClick={() => file.current?.click()} title={t.edMarksImport} aria-label={t.edMarksImport}>
                <Upload size={ICON.sm} />
              </button>
            </>
          )}
          {onExport && marks.length > 0 && (
            <button className="icon-btn" onClick={onExport} title={t.edMarksExport} aria-label={t.edMarksExport}>
              <Download size={ICON.sm} />
            </button>
          )}
          {onCopy && sorted.length > 0 && (
            <button className="icon-btn" onClick={() => onCopy(marksText(t, sorted))} title={t.edMarksCopy} aria-label={t.edMarksCopy}>
              <ClipboardCopy size={ICON.sm} />
            </button>
          )}
          {onSummary && marks.length > 0 && (
            <button className="icon-btn" onClick={onSummary} title={t.edMarksSummary} aria-label={t.edMarksSummary}>
              <FileText size={ICON.sm} />
            </button>
          )}
        </span>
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
                {counts.map(([k, n]) => (
                  <option key={k} value={k}>
                    {`${k} (${n})`}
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
        {marks.length >= SEARCH_FROM && (
          <label className="recent-filter ed-marks-search">
            <Search size={ICON.sm} aria-hidden />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t.edMarksSearch} aria-label={t.edMarksSearch} aria-describedby="ed-marks-count" dir="auto" />
          </label>
        )}
        <p className="sr-only" role="status" id="ed-marks-count">
          {query.trim() || kind ? t.commentsShown(sorted.length, marks.length) : ""}
        </p>
        {marks.length > 0 && !sorted.length && <p className="ed-muted">{t.searchNone}</p>}
        {/* Filtered: everything shown can go at once (the editor's Undo brings it back). */}
        {onDeleteMany && (query.trim() || kind) && sorted.length > 1 && (
          <button type="button" className="btn btn-ghost btn-sm ed-marks-delall" onClick={() => onDeleteMany(sorted.map((m) => m.id))}>
            <Trash2 size={ICON.sm} />
            {t.edMarksDeleteShown(sorted.length)}
          </button>
        )}
        <ul className="ed-marks" ref={list} onKeyDown={onRovingKey}>
          {sorted.map((m) => {
            const ex = markExcerpt(m);
            return (
              <li key={m.id} aria-current={m.id === selected ? "true" : undefined}>
                <button
                  className="ed-mark-row"
                  onClick={() => onPick(m)}
                  aria-keyshortcuts="Delete"
                  // Delete removes the focused mark (the editor's Undo brings it back); focus moves on.
                  onKeyDown={(e) => {
                    if (e.key !== "Delete") return;
                    e.preventDefault();
                    e.stopPropagation();
                    const row = e.currentTarget.closest("li");
                    (row?.nextElementSibling ?? row?.previousElementSibling)?.querySelector<HTMLElement>(".ed-mark-row")?.focus();
                    onDelete(m.id);
                  }}
                >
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
