import { useEffect, useRef, useState } from "react";
import { ClipboardCopy, Download, FileCode2, FileText, FileType2, Palette, Search, Trash2, Upload } from "lucide-react";
import MoreMenu from "../reader/MoreMenu";
import { PHONE_MAX } from "../ui/breakpoints";
import { colorKeyOf, colorsIn, meaningOf, nameColor, type ColorNames } from "./colorNames";
import { matchWords } from "../text/fold";
import { onRovingKey } from "../ui/roving";

/** A search box shows once there are this many marks. */
const SEARCH_FROM = 10;
import { useT, type Strings } from "../i18n";
import { COLORS, hexOf, isMarkup, type Mark, type Markup } from "./marks";
import { ICON } from "../shell/icons";

type Props = {
  marks: Mark[];
  selected: string | null;
  onPick(m: Mark): void;
  onDelete(id: string): void;
  onClose(): void;
  /** Comments out: to XFDF (other PDF apps), plain text or Word; in from XFDF; and a printable summary. */
  onExport?(as: "xfdf" | "text" | "word"): void;
  onImport?(xml: string): void;
  onSummary?(): void;
  /** Deletes the marks the list shows (when it is filtered); the editor's Undo brings them back. */
  onDeleteMany?(ids: string[]): void;
  /** Copies the list as text. */
  onCopy?(text: string): void;
  /** What each colour means ("Dialogue"), and a change to it. */
  colorNames?: ColorNames;
  onColorNames?(n: ColorNames): void;
};

/** The marks as text, one a line: "Page 3 · Highlight · Sara · the words" (who wrote it when the file says). */
export const marksText = (t: Strings, list: Mark[], names: ColorNames = {}): string =>
  list.map((m) => [t.edPage(m.page + 1), kindLabel(t, m), meaningOf(m, names), m.author, markExcerpt(m, 400)].filter(Boolean).join(" · ")).join("\n");

/** The words a mark carries, if any: a note's or text box's text, the text under a highlight. */
export function markExcerpt(m: Mark, max = 80): string {
  const s = (m.kind === "note" ? m.text || m.file?.name || "" : m.kind === "text" ? m.text : isMarkup(m) ? markupWords(m) : "").replace(/\s+/g, " ").trim();
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
}

/** A markup in words: the words it marks, then its comment («words» — comment) or its replacement («words» → new). */
export function markupWords(m: Markup): string {
  const quote = m.text?.trim() ? `«${m.text.trim()}»` : "";
  if (m.kind === "strike" && m.replace !== undefined) return [quote, m.replace.trim()].filter(Boolean).join(" → ");
  return [quote, m.comment?.trim() ?? ""].filter(Boolean).join(" — ");
}

/** A mark's kind as the list names it: a cloud and an insert mark read apart from a box and a note. */
export function kindLabel(t: Strings, m: Mark): string {
  if (m.kind === "rect" && m.cloud) return t.edCloudKind;
  if (m.kind === "rect" && m.link) return t.edLink;
  if (m.kind === "rect" && m.field) return t.edFieldKinds[m.field.kind];
  if (m.kind === "ink" && m.poly) return m.measure ? t.edMeasure : m.poly === "closed" ? t.edPolygon : t.edPolyline;
  if (m.kind === "note" && m.caret) return t.edCaretKind;
  if (m.kind === "strike" && m.replace !== undefined) return t.edReplaceTool;
  if (m.kind === "note" && m.file) return t.edAttachKind;
  return t.edKinds[m.kind];
}

export type MarkOrder = "page" | "new";

/** The palette's name for a colour code ("Yellow"), or "" for a colour picked by hand. */
export function paletteName(t: Strings, hex: string): string {
  const k = Object.entries(COLORS).find(([, c]) => hexOf(c) === hex)?.[0];
  return k ? t.edColors[k as keyof Strings["edColors"]] : "";
}

/** How many marks of each kind (by label), in the order the kinds first appear. */
export function kindCounts(t: Strings, marks: Mark[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const m of marks) counts.set(kindLabel(t, m), (counts.get(kindLabel(t, m)) ?? 0) + 1);
  return [...counts];
}

/**
 * The marks the list shows: one kind (by its label) or all, of one colour ("#rrggbb") or all, matching
 * `query` (forgiving, the colour's meaning too), by page or newest first.
 */
export function listMarks(t: Strings, marks: Mark[], kind: string | null, order: MarkOrder, query = "", color: string | null = null, names: ColorNames = {}): Mark[] {
  const shown = marks.filter(
    (m) => (!kind || kindLabel(t, m) === kind) && (!color || colorKeyOf(m) === color) && (!query.trim() || matchWords(query, kindLabel(t, m), meaningOf(m, names), markExcerpt(m, 400))),
  );
  return order === "new" ? [...shown].reverse() : [...shown].sort((a, b) => a.page - b.page);
}

/** Everything added to the document, page by page (a bottom sheet on phones), to find, select or delete it. */
export default function MarksPanel({ marks, selected, onPick, onDelete, onClose, onExport, onImport, onSummary, onDeleteMany, onCopy, colorNames = {}, onColorNames }: Props) {
  const t = useT();
  const file = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<string | null>(null);
  const [order, setOrder] = useState<MarkOrder>("page");
  const [query, setQuery] = useState("");
  const [color, setColor] = useState<string | null>(null);
  const [exportAt, setExportAt] = useState<{ x: number; y: number } | null | false>(false);
  const [meanings, setMeanings] = useState(false);
  const counts = kindCounts(t, marks);
  const kinds = counts.map(([k]) => k);
  const colors = colorsIn(marks);
  const shade = color && colors.some(([c]) => c === color) ? color : null;
  const sorted = listMarks(t, marks, kind && kinds.includes(kind) ? kind : null, order, query, shade, colorNames);
  /** A colour as the list names it: its meaning, else its palette name, else its code. */
  const colorLabel = (hex: string) => colorNames[hex] || paletteName(t, hex) || hex;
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
            <button
              className="icon-btn"
              aria-haspopup="menu"
              aria-expanded={exportAt !== false}
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                const rtl = document.documentElement.dir === "rtl";
                setExportAt(window.innerWidth <= PHONE_MAX ? null : { x: rtl ? r.right : r.left, y: r.bottom + 6 });
              }}
              title={t.edMarksExport}
              aria-label={t.edMarksExport}
            >
              <Download size={ICON.sm} />
            </button>
          )}
          {onCopy && sorted.length > 0 && (
            <button className="icon-btn" onClick={() => onCopy(marksText(t, sorted, colorNames))} title={t.edMarksCopy} aria-label={t.edMarksCopy}>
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
      {onExport && exportAt !== false && (
        <MoreMenu
          label={t.edMarksExport}
          at={exportAt}
          sheet={!exportAt}
          onClose={() => setExportAt(false)}
          items={[
            { label: t.edExportWord, icon: FileType2, run: () => onExport("word") },
            { label: t.edExportText, icon: FileText, run: () => onExport("text") },
            { label: t.edExportXfdf, icon: FileCode2, run: () => onExport("xfdf"), group: 1 },
          ]}
        />
      )}
      <div className="ed-forms-body">
        {!marks.length && <p className="ed-muted">{t.edMarksEmpty}</p>}
        {onColorNames && colors.length > 0 && (
          <button type="button" className="btn btn-ghost btn-sm ed-meanings-btn" aria-expanded={meanings} onClick={() => setMeanings(!meanings)}>
            <Palette size={ICON.sm} />
            {t.edColorMeanings}
          </button>
        )}
        {/* What each colour means: named once, then shown in the list, the filter, the summary and the exports. */}
        {meanings && onColorNames && colors.length > 0 && (
          <div className="ed-meanings" role="group" aria-label={t.edColorMeanings}>
            <p className="ed-muted">{t.edColorMeaningsHint}</p>
            {colors.map(([hex]) => (
              <label key={hex} className="ed-meaning">
                <span className="ed-mark-dot" style={{ background: hex }} aria-hidden />
                <input
                  className="text-input"
                  dir="auto"
                  defaultValue={colorNames[hex] ?? ""}
                  placeholder={paletteName(t, hex) || hex}
                  aria-label={t.edColorMeaningOf(paletteName(t, hex) || hex)}
                  onBlur={(e) => {
                    if ((colorNames[hex] ?? "") !== e.target.value.trim()) onColorNames(nameColor(colorNames, hex, e.target.value));
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                    e.stopPropagation();
                  }}
                />
              </label>
            ))}
          </div>
        )}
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
            {colors.length > 1 && (
              <label>
                <span className="ed-muted">{t.edMarksColor}</span>
                <select value={shade ?? ""} onChange={(e) => setColor(e.target.value || null)}>
                  <option value="">{t.edMarksAllColors}</option>
                  {colors.map(([hex, n]) => (
                    <option key={hex} value={hex}>
                      {`${colorLabel(hex)} (${n})`}
                    </option>
                  ))}
                </select>
              </label>
            )}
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
          {query.trim() || kind || shade ? t.commentsShown(sorted.length, marks.length) : ""}
        </p>
        {marks.length > 0 && !sorted.length && <p className="ed-muted">{t.searchNone}</p>}
        {/* Filtered: everything shown can go at once (the editor's Undo brings it back). */}
        {onDeleteMany && (query.trim() || kind || shade) && sorted.length > 1 && (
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
                    <span>
                      {kindLabel(t, m)}
                      {meaningOf(m, colorNames) && <span className="ed-meaning-tag">{meaningOf(m, colorNames)}</span>}
                      {m.author && (
                        <span className="ed-muted">
                          {" · "}
                          <bdi>{m.author}</bdi>
                        </span>
                      )}
                    </span>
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
