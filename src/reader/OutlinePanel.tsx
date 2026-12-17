import { useEffect, useRef, useState, type RefObject } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { useT } from "../i18n";
import Illustration from "../shell/Illustration";
import { pageLayout, type PageLayout } from "../text/search";
import { pageLabel } from "./pageLabels";
import { onRovingKey } from "../ui/roving";
import { typeahead } from "./typeahead";
import { flattenOutline, headingOutline, shownOutline, type OutlineItem } from "./outline";

/** From this many entries on, the contents get a filter box. */
const OUTLINE_FILTER_AT = 20;

/** The list once built, kept by the reader so switching tabs doesn't build it again. */
export type OutlineCache = { doc: PDFDocumentProxy; items: OutlineItem[]; built: boolean };

type Props = {
  doc: PDFDocumentProxy;
  current: number;
  /** `top`: the entry's place on its page (PDF user space), when known. */
  onPick(page: number, top?: number): void;
  cache: RefObject<OutlineCache | null>;
  /** Page text already read (by search), shared so headings needn't read it again. */
  layouts: Map<number, PageLayout>;
  /** The file's printed page names ("iv"): the entries show those, as the book's own contents do. */
  labels?: string[] | null;
};

export default function OutlinePanel({ doc, current, onPick, cache, layouts, labels }: Props) {
  const t = useT();
  const kept = cache.current?.doc === doc ? cache.current : null;
  const [items, setItems] = useState<OutlineItem[] | null>(kept?.items ?? null);
  /** True when the list was built from the document's headings (it has no outline of its own). */
  const [built, setBuilt] = useState(kept?.built ?? false);
  // Long contents: fold to the chapters, or filter by a word.
  const [topOnly, setTopOnly] = useState(false);
  const [query, setQuery] = useState("");
  // Opening the contents of a long book shows the chapter being read, not the first entries.
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    list.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest" });
  }, [items, current, topOnly]);
  useEffect(() => {
    if (cache.current?.doc === doc) return;
    let alive = true;
    setItems(null);
    setBuilt(false);
    const read = async (d: PDFDocumentProxy, i: number) => {
      let l = layouts.get(i);
      if (!l) layouts.set(i, (l = await pageLayout(d, i)));
      return l;
    };
    flattenOutline(doc)
      .catch(() => [])
      .then(async (x) => {
        if (x.length) return { items: x, built: false };
        const h = await headingOutline(doc, read, () => alive);
        return { items: h, built: h.length > 0 };
      })
      .then(
        (r) => {
          cache.current = { doc, ...r };
          if (!alive) return;
          setBuilt(r.built);
          setItems(r.items);
        },
        () => alive && setItems([]), // cancelled (left the tab): nothing kept, built again next time
      );
    return () => {
      alive = false;
    };
  }, [doc, cache, layouts]);

  if (!items) return <p className="panel-note">{t.loading}</p>;
  if (items.length === 0)
    return (
      <div className="panel-note">
        <Illustration kind="outline" />
        <p>{t.outlineEmpty}</p>
      </div>
    );

  // The chapter you're in: the last entry starting at or before the current page.
  let here = -1;
  items.forEach((it, i) => {
    if (it.page <= current) here = i;
  });

  const nested = items.some((it) => it.depth > 0);
  const long = items.length > OUTLINE_FILTER_AT;
  const shown = shownOutline(items, { topOnly, query, here });

  return (
    <>
    {built && <p className="panel-note">{t.outlineBuilt}</p>}
    {(nested || long) && (
      <div className="outline-tools">
        {long && (
          <input
            type="search"
            className="outline-filter"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            // Enter opens the first match; ↓ moves into the list; Escape empties the box.
            onKeyDown={(e) => {
              if (e.key === "Enter" && shown[0]) {
                e.preventDefault();
                onPick(shown[0].item.page, shown[0].item.top);
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                e.currentTarget.closest(".reader-panel, .panel-body")?.querySelector<HTMLElement>(".outline button")?.focus();
              } else if (e.key === "Escape" && query) {
                e.preventDefault();
                e.stopPropagation();
                setQuery("");
              }
            }}
            placeholder={t.outlineFilter}
            aria-label={t.outlineFilter}
            aria-describedby="outline-count"
            dir="auto"
          />
        )}
        {long && (
          <span className="sr-only" role="status" id="outline-count">
            {query.trim() ? t.commentsShown(shown.length, items.length) : ""}
          </span>
        )}
        {nested && !query && (
          <button type="button" className="link-btn" aria-pressed={topOnly} onClick={() => setTopOnly((v) => !v)}>
            {topOnly ? t.outlineExpand : t.outlineCollapse}
          </button>
        )}
      </div>
    )}
    {shown.length === 0 && <p className="panel-note">{t.searchNone}</p>}
    <ul
      className="outline"
      ref={list}
      // ↑/↓ (Home, End) move between the entries; a typed letter goes to the next title starting with it.
      onKeyDown={(e) => {
        const btns = [...e.currentTarget.querySelectorAll<HTMLElement>("button")];
        const i = btns.indexOf(document.activeElement as HTMLElement);
        if (i >= 0 && e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey && !e.altKey) {
          const to = typeahead(shown.map((s) => s.item.title), i, e.key);
          if (to < 0) return;
          e.preventDefault();
          e.stopPropagation();
          btns[to].focus();
        } else onRovingKey(e);
      }}
    >
      {shown.map(({ item: it, i }) => (
        <li key={i}>
          <button
            dir="auto"
            aria-current={i === here ? "true" : undefined}
            style={{ paddingInlineStart: 12 + it.depth * 16 }}
            onClick={() => onPick(it.page, it.top)}
          >
            {/* One hairline per level, under the parent's title: the tree reads at a glance. */}
            {Array.from({ length: it.depth }, (_, k) => (
              <span key={k} className="outline-guide" style={{ insetInlineStart: 18 + k * 16 }} aria-hidden />
            ))}
            <span className="outline-title">{it.title}</span>
            <span className="outline-page" dir="auto">
              {pageLabel(labels, it.page) ?? it.page}
            </span>
          </button>
        </li>
      ))}
    </ul>
    </>
  );
}
