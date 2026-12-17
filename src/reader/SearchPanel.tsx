import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, ClipboardCopy, LoaderCircle, Search, X } from "lucide-react";
import { onRovingKey } from "../ui/roving";
import { useT } from "../i18n";
import Illustration from "../shell/Illustration";
import { matchesPerPage, snippet, type Match, type PageLayout } from "../text/search";
import { ICON } from "../shell/icons";
import { clearSearchHistory, loadSearchHistory, saveSearchHistory, SEARCH_HISTORY_MAX } from "../prefs";
import { pushRecent } from "../files/mru";
import { pageLabel } from "./pageLabels";

/** The results list shows this many hits at a time ("Show more" adds as many); the counter counts them all. */
export const SHOWN_RESULTS = 500;

export type SearchState = {
  query: string;
  exact: boolean;
  matchCase: boolean;
  wholeWord: boolean;
  results: Match[];
  current: number;
  scanning: { done: number; total: number } | null;
  noText: boolean;
};

type Props = {
  state: SearchState;
  layouts: Map<number, PageLayout>;
  focusToken: number;
  onChange(patch: Partial<SearchState>): void;
  onPick(index: number): void;
  /** False in a password-protected file: its searches are not remembered. */
  keepHistory?: boolean;
  /** Copies the results as text. */
  onCopy?(): void;
  /** The file's printed page names ("iv"), shown beside the page numbers. */
  labels?: string[] | null;
};

export default function SearchPanel({ state, layouts, focusToken, onChange, onPick, keepHistory = true, onCopy, labels }: Props) {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, [focusToken]);

  const at = state.current;
  useEffect(() => {
    listRef.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest" });
  }, [at]);

  // The last few searches on this device, offered while the box is empty.
  const [history, setHistory] = useState(loadSearchHistory);
  const remember = () => {
    const q = state.query.trim();
    if (!q || !state.results.length || !keepHistory) return;
    const next = pushRecent(history, q, SEARCH_HISTORY_MAX);
    setHistory(next);
    saveSearchHistory(next);
  };

  const n = state.results.length;
  // A new search starts with the first page of results again.
  const [shown, setShown] = useState(SHOWN_RESULTS);
  useEffect(() => setShown(SHOWN_RESULTS), [state.results]);
  const perPage = matchesPerPage(state.results);
  const step = (d: 1 | -1) => {
    if (!n) return;
    remember();
    // No hit chosen yet (the scan hasn't reached the page being read): from either end.
    onPick(at < 0 ? (d > 0 ? 0 : n - 1) : (at + d + n) % n);
  };

  return (
    <div className="search-panel">
      <div className="search-box">
        {/* While the pages are read, the magnifier turns into a spinner. */}
        {state.scanning ? <LoaderCircle size={ICON.sm} className="spin" aria-hidden /> : <Search size={ICON.sm} aria-hidden />}
        <input
          ref={input}
          dir="auto"
          type="search"
          value={state.query}
          placeholder={t.searchPlaceholder}
          aria-label={t.searchPlaceholder}
          onChange={(e) => onChange({ query: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              step(e.shiftKey ? -1 : 1);
            } else if (e.key === "ArrowDown" && n) {
              // Into the results; the arrows then move between them.
              e.preventDefault();
              listRef.current?.querySelector<HTMLElement>("button")?.focus();
            } else if (e.key === "Escape" && state.query) {
              // First Escape empties the box; the next one is the reader's (it closes the file).
              e.preventDefault();
              e.stopPropagation();
              onChange({ query: "" });
            }
          }}
        />
        {state.query && (
          <button
            type="button"
            className="field-clear"
            onClick={() => {
              onChange({ query: "" });
              input.current?.focus();
            }}
            aria-label={t.clear}
            title={t.clear}
          >
            <X size={ICON.sm} />
          </button>
        )}
      </div>
      {/* Say what the default does, so the vowel-blind search isn't a hidden feature. */}
      {!state.exact && !state.query && <p className="search-tip">{t.searchTip}</p>}
      {!state.query && history.length > 0 && (
        <div className="search-history">
          <span className="search-history-head">
            {t.searchRecent}
            <button
              type="button"
              className="link-btn"
              onClick={() => {
                clearSearchHistory();
                setHistory([]);
              }}
            >
              {t.clear}
            </button>
          </span>
          <span className="search-history-list">
            {history.map((q) => (
              <span key={q} className="chip-pair">
                <button type="button" className="chip" dir="auto" onClick={() => onChange({ query: q })}>
                  {q}
                </button>
                <button
                  type="button"
                  className="chip-x"
                  aria-label={t.searchForget(q)}
                  title={t.searchForget(q)}
                  onClick={() => {
                    const next = history.filter((h) => h !== q);
                    setHistory(next);
                    saveSearchHistory(next);
                  }}
                >
                  <X size={ICON.sm} />
                </button>
              </span>
            ))}
          </span>
        </div>
      )}
      <label className="check">
        <input type="checkbox" checked={state.exact} onChange={(e) => onChange({ exact: e.target.checked })} />
        {t.searchExact}
      </label>
      <label className="check">
        <input type="checkbox" checked={state.matchCase} onChange={(e) => onChange({ matchCase: e.target.checked })} />
        {t.searchMatchCase}
      </label>
      <label className="check">
        <input type="checkbox" checked={state.wholeWord} onChange={(e) => onChange({ wholeWord: e.target.checked })} />
        {t.searchWholeWord}
      </label>

      {!state.noText && !state.scanning && state.query.trim() !== "" && n === 0 && (
        <div className="panel-note">
          <Illustration kind="search" />
        </div>
      )}
      <div className="search-status">
        <span aria-live="polite">
          {state.noText
            ? t.errors.noText
            : state.scanning
              ? t.searchScanning(state.scanning.done, state.scanning.total)
              : state.query.trim()
                ? n
                  ? at >= 0
                    ? `${at + 1} / ${t.searchCount(n)}`
                    : t.searchCount(n)
                  : t.searchNone
                : ""}
        </span>
        <span className="search-nav">
          {onCopy && n > 0 && (
            <button className="icon-btn" onClick={onCopy} aria-label={t.searchCopy} title={t.searchCopy}>
              <ClipboardCopy size={ICON.sm} />
            </button>
          )}
          <button className="icon-btn" disabled={!n} onClick={() => step(-1)} aria-label={t.prevResult} title={t.prevResult}>
            <ChevronUp size={ICON.md} />
          </button>
          <button className="icon-btn" disabled={!n} onClick={() => step(1)} aria-label={t.nextResult} title={t.nextResult}>
            <ChevronDown size={ICON.md} />
          </button>
        </span>
      </div>

      <ol className="search-results" ref={listRef} onKeyDown={onRovingKey} aria-label={n ? t.searchCount(n) : undefined}>
        {state.results.slice(0, shown).map((m, i) => {
          const text = layouts.get(m.page)?.text ?? "";
          const [a, b, c] = snippet(text, m);
          const firstOfPage = i === 0 || state.results[i - 1].page !== m.page;
          return (
            <li key={`${m.page}-${m.start}`}>
              {firstOfPage && (
                <div className="result-page">
                  {t.recentPage(m.page + 1)}
                  {pageLabel(labels, m.page + 1) && <bdi className="result-page-label"> ({pageLabel(labels, m.page + 1)})</bdi>}
                  {(perPage.get(m.page) ?? 0) > 1 && <span className="result-page-n"> · {perPage.get(m.page)}</span>}
                </div>
              )}
              <button
                dir="auto"
                aria-current={i === at ? "true" : undefined}
                onClick={() => {
                  remember();
                  onPick(i);
                }}
              >
                {a}
                <mark>{b}</mark>
                {c}
              </button>
            </li>
          );
        })}
      </ol>
      {n > shown && (
        <p className="search-more">
          {t.searchShowingFirst(shown, n)}
          <button type="button" className="link-btn" onClick={() => setShown((s) => s + SHOWN_RESULTS)}>
            {t.searchShowMore}
          </button>
        </p>
      )}
    </div>
  );
}
