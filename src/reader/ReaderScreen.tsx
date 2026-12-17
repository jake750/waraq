import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { copyText } from "../ui/clipboard";
import InfoPanel from "./InfoPanel";
import { SignatureBar } from "./Signatures";
import { checkSignatures, hasSignatures, type SigInfo } from "../sign/verify";
import { Undo2 } from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { useT } from "../i18n";
import { useBack } from "../shell/back";
import { findMatches, pageLayout, type FoldCache, type Match, type PageLayout } from "../text/search";
import { matchRects, pageHits, type PageHits } from "./highlight";
import OutlinePanel, { type OutlineCache } from "./OutlinePanel";
import Reader, { type ReaderControls } from "./Reader";
import SearchPanel, { type SearchState } from "./SearchPanel";
import Thumbnails from "./Thumbnails";
import { ICON } from "../shell/icons";
import Presence from "../ui/Presence";
import { useSheetDrag } from "../ui/useSheetDrag";
import { startLayout } from "../ui/breakpoints";
import { Bookmark as BookmarkIcon, X, Pause, Play, Volume2, LoaderCircle, Pencil, ClipboardCopy } from "lucide-react";
import { canSpeak, deviceVoice, narrator, type NarratorStatus } from "./speech";
import { useWakeLock } from "../ui/wakeLock";
import { pacer } from "../ui/pace";
import { whenIdle } from "../ui/idle";
import { loadPanelOpen, loadPanelTab, loadSearchOptions, saveSearchOptions, loadSpeechRate, savePanelOpen, savePanelTab, saveSpeechRate, SPEECH_RATES } from "../prefs";
import { bookmarkLabel, bookmarksText, renameBookmark, toggleBookmark, type Bookmark } from "./bookmarks";
import { loadPageLabels, pageLabel } from "./pageLabels";
import { NO_JUMPS, recordJump, walkJumps } from "./jumps";
import { loadBookmarks, saveBookmarks } from "../prefs";
import { firstHitFrom, pageText, resultsText } from "../text/search";
import CommentsPanel, { type CommentsState } from "./CommentsPanel";
import { documentComments, hasComments, type Comment } from "./comments";
import { isAndroid } from "../platform";
import type { Mark } from "../editor/marks";

type Tab = "thumbs" | "outline" | "search" | "comments" | "marks" | "info";

type Props = {
  doc: PDFDocumentProxy;
  docKey: string;
  name: string;
  initialPage?: number;
  /** Opened with a password: nothing of it is kept on the device (no past searches). */
  locked?: boolean;
  onPageChange(page: number): void;
  onClose(): void;
  /** Opens the editor, at `page` (1-based) with `marks` already added. */
  onEdit?(start?: { page: number; marks: Mark[] }): void;
  onConvert?(): void;
  onReveal?(): void;
  onShare?(): void;
  onPrint?(opts?: { comments?: boolean }): void;
  /** Saves a file kept inside the document (an attachment) next to it. */
  onSaveFile?(name: string, bytes: Uint8Array): void;
  /** A part of a page copied as a picture (saved when it couldn't go on the clipboard). */
  onSnapshot?(png: Uint8Array, page: number, copied: boolean): void;
  onSnapshotMiss?(): void;
  /** The open files as tabs, shown over the reader. */
  tabs?: ReactNode;
  /** A short message at the bottom of the screen (the app's toast). */
  onNotice?(msg: string, undo?: () => void): void;
};

/**
 * Typing pauses this long before the search runs. Short: the scan is cancelled by the next key
 * anyway, and its first results come in after ten pages.
 */
const SEARCH_PAUSE_MS = 150;

/** Side work on a newly opened file (signatures, comments) waits this long, so page 1 comes first. */
const AFTER_FIRST_PAGES_MS = 1200;

const isPhone = () => window.matchMedia?.("(max-width: 719px)").matches ?? false;

/** The reader plus its side panel: thumbnails, table of contents and search. */
export default function ReaderScreen(p: Props) {
  const t = useT();
  const { doc } = p;
  // After a jump from the contents, thumbnails or search: the page to go back to.
  const [backTo, setBackTo] = useState<number | null>(null);
  // The reader's goTo and page, there whether the side panel is open or not.
  const api = useRef<ReaderControls["current"]>(null);
  // Every jump is also kept in a history, for Alt+← / Alt+→ (jumps.ts).
  const jumps = useRef(NO_JUMPS);
  // Kept with the place on the page (12.4), so going back lands on the lines you left, not the page's top.
  const jumped = useCallback((from: number) => {
    const at = api.current?.at();
    const spot = at !== undefined && Math.floor(at) === from ? at : from;
    setBackTo(spot);
    jumps.current = recordJump(jumps.current, spot);
  }, []);
  const pageRef = useRef(p.initialPage ?? 1);
  // Open beside the page on wide screens; phones and upright tablets keep the page whole.
  // A wide screen keeps the panel the way it was last left; phones always start on the page.
  const [panelOpen, setPanelOpen] = useState(() => {
    const wide = startLayout(window.innerWidth).readerPanel;
    return wide && loadPanelOpen(true);
  });
  const panelDrag = useSheetDrag(() => setPanelOpen(false));
  // On a phone the panel covers the page: back closes it first.
  useBack(panelOpen && isPhone(), () => setPanelOpen(false));
  const [tab, setTab] = useState<Tab>(loadPanelTab);
  useEffect(() => {
    if (tab !== "search") savePanelTab(tab);
  }, [tab]);
  useEffect(() => {
    if (startLayout(window.innerWidth).readerPanel) savePanelOpen(panelOpen);
  }, [panelOpen]);
  const [ratio, setRatio] = useState(1.414);
  const [focusToken, setFocusToken] = useState(0);
  const layouts = useRef(new Map<number, PageLayout>());
  // Each page's text folded for searching, so the next query (each key typed) needn't fold it again.
  const folds = useRef<FoldCache>(new Map());
  const [layersKey, setLayersKey] = useState(0);
  // The document's digital signatures, checked once per document; the bar can be put away.
  const [sigs, setSigs] = useState<SigInfo[]>([]);
  const [sigBar, setSigBar] = useState(true);
  // Checked once the first pages are drawn: it copies the whole file back from pdf.js's worker and
  // scans it, which on a big book would hold page 1 back.
  useEffect(() => {
    let live = true;
    setSigs([]);
    setSigBar(true);
    const cancel = whenIdle(
      () =>
        void doc
          .getData()
          .then((bytes) => (live && hasSignatures(bytes) ? checkSignatures(bytes) : []))
          .then((s) => live && setSigs(s))
          .catch(() => {}),
      AFTER_FIRST_PAGES_MS,
    );
    return () => {
      live = false;
      cancel();
    };
  }, [doc]);
  // Read aloud: one narrator per document; it turns the pages as it reads.
  const [rate, setRate] = useState(loadSpeechRate);
  const [speech, setSpeech] = useState<{ status: NarratorStatus; page: number; error?: "no-voice" | "engine-failed" }>({ status: "idle", page: 1 });
  // The screen stays on while a page is read aloud.
  useWakeLock(speech.status === "playing" || speech.status === "loading");
  const voice = useMemo(
    () =>
      canSpeak()
        ? narrator({
            pageCount: doc.numPages,
            text: (page) => pageText(doc, page - 1),
            voice: deviceVoice(),
            onPage: (page) => {
              setSpeech((s) => ({ ...s, page }));
              if (pageRef.current !== page) api.current?.goTo(page);
            },
            onStatus: (status) => setSpeech((s) => ({ ...s, status, error: status === "loading" ? undefined : s.error })),
            onError: (error) => setSpeech((s) => ({ ...s, error })),
          })
        : null,
    [doc],
  );
  useEffect(() => () => voice?.stop(), [voice]);
  const readAloud = useCallback((page: number) => voice?.start(page), [voice]);
  // The user's bookmarks in this document (kept on this device).
  const [marks, setMarks] = useState<Bookmark[]>(() => loadBookmarks(p.docKey));
  const [renaming, setRenaming] = useState<number | null>(null);
  const markedPages = useMemo(() => new Map(marks.map((b) => [b.page, b.label])), [marks]);
  // Printed page names ("iv"), for the page box and the thumbnails; most files have none.
  const [labels, setLabels] = useState<string[] | null>(null);
  useEffect(() => {
    let alive = true;
    loadPageLabels(doc).then((l) => alive && setLabels(l));
    return () => {
      alive = false;
    };
  }, [doc]);
  const toggleMark = useCallback(
    async (page: number) => {
      const label = marks.some((b) => b.page === page) ? "" : bookmarkLabel(await pageText(doc, page - 1).catch(() => ""));
      setMarks((list) => {
        const next = toggleBookmark(list, page, label);
        saveBookmarks(p.docKey, next);
        return next;
      });
    },
    [doc, marks, p.docKey],
  );
  const outline = useRef<OutlineCache | null>(null);
  const [search, setSearch] = useState<SearchState>(() => ({
    query: "",
    ...loadSearchOptions(),
    results: [],
    current: 0,
    scanning: null,
    noText: false,
  }));
  // The options carry over to the next file.
  useEffect(() => saveSearchOptions({ exact: search.exact, matchCase: search.matchCase, wholeWord: search.wholeWord }), [search.exact, search.matchCase, search.wholeWord]);

  useEffect(() => {
    doc
      .getPage(1)
      .then((pg) => {
        const v = pg.getViewport({ scale: 1 });
        setRatio(v.height / v.width);
      })
      .catch(() => {});
  }, [doc]);

  // Run the search over every page, reusing extracted text; newer queries cancel older ones.
  // A new search opens on the first hit from the page being read, until a hit is picked by hand.
  const autoHit = useRef(true);
  const { query, exact, matchCase, wholeWord } = search;
  useEffect(() => {
    let cancelled = false;
    const q = query.trim();
    const from = pageRef.current - 1;
    autoHit.current = true;
    if (!q) {
      setSearch((s) => ({ ...s, results: [], current: 0, scanning: null, noText: false }));
      return;
    }
    const timer = setTimeout(async () => {
      // "No searchable text" only when every page is empty (a cover/title page may be an image).
      let anyText = false;
      const opts = { loose: !exact, caseSensitive: matchCase, wholeWord };
      const found: (Match & { page: number })[] = [];
      // Results go out a few times a second (each copy re-outlines every hit so far), not per 10 pages.
      const due = pacer(120);
      for (let i = 0; i < doc.numPages; i++) {
        if (cancelled) return;
        let layout = layouts.current.get(i);
        if (!layout) {
          layout = await pageLayout(doc, i).catch(() => ({ text: "", boxes: [] }));
          layouts.current.set(i, layout);
        }
        if (layout.text.trim()) anyText = true;
        for (const m of findMatches([layout.text], q, opts, folds.current)) found.push({ ...m, page: i });
        if (due(i === doc.numPages - 1)) {
          const done = i + 1;
          const snapshot = [...found];
          if (!cancelled)
            setSearch((s) => ({
              ...s,
              results: snapshot,
              noText: done === doc.numPages && !anyText,
              scanning: done < doc.numPages ? { done, total: doc.numPages } : null,
              current: autoHit.current
                ? firstHitFrom(snapshot, from, done === doc.numPages)
                : Math.min(s.current, Math.max(0, snapshot.length - 1)),
            }));
        }
      }
    }, SEARCH_PAUSE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [doc, query, exact, matchCase, wholeWord]);

  // Every hit is outlined once per search; stepping to the next hit redraws only its page.
  const { results, current: at } = search;
  const hitsBefore = useRef<PageHits | undefined>(undefined);
  const byPage = useMemo(() => (hitsBefore.current = pageHits(results, (pg) => layouts.current.get(pg), hitsBefore.current)), [results]);
  const allHits = useMemo(() => new Map([...byPage].map(([pg, h]) => [pg, h.rects])), [byPage]);
  const highlights = useMemo(() => {
    const hit = results[at];
    const layout = hit && layouts.current.get(hit.page);
    if (!hit || !layout) return allHits;
    const map = new Map(allHits);
    map.set(hit.page + 1, (byPage.get(hit.page + 1)?.matches ?? []).flatMap((m) => matchRects(layout, m, m === hit)));
    return map;
  }, [allHits, byPage, results, at]);

  const focus = results[at] ?? null;
  // F3 / Shift+F3: the next or previous hit, whether the panel is open or not.
  const hitCount = useRef(0);
  hitCount.current = results.length;
  const findStep = useCallback((d: 1 | -1) => {
    const n = hitCount.current;
    if (!n) return;
    setBackTo((b) => b ?? pageRef.current);
    autoHit.current = false;
    setSearch((s) => ({ ...s, current: s.current < 0 ? (d > 0 ? 0 : n - 1) : (s.current + d + n) % n }));
  }, []);

  // Whether "Print without comments" makes sense (desktop: Android prints the file as it is).
  const [printClean, setPrintClean] = useState(false);
  const canPrint = !!p.onPrint;
  useEffect(() => {
    setPrintClean(false);
    if (!canPrint || isAndroid()) return;
    let cancelled = false;
    // Reads every page's annotations (up to 400 pages): not while the first pages are being drawn.
    const cancel = whenIdle(() => void hasComments(doc, 400, () => cancelled).then((yes) => !cancelled && setPrintClean(yes), () => {}), AFTER_FIRST_PAGES_MS);
    return () => {
      cancelled = true;
      cancel();
    };
  }, [doc, canPrint]);

  // The file's own comments, read once the Comments tab is first opened.
  const [comments, setComments] = useState<CommentsState | null>(null);
  const [picked, setPicked] = useState<Comment | null>(null);
  useEffect(() => {
    if (tab !== "comments" || comments) return;
    let cancelled = false;
    setComments({ list: [], done: 0, total: doc.numPages });
    // A few updates a second, not one (and a copy of the whole list) per page.
    const due = pacer(150);
    documentComments(
      doc,
      (found, done) => !cancelled && due(done === doc.numPages) && setComments({ list: [...found], done, total: doc.numPages }),
      () => cancelled,
    ).catch(() => !cancelled && setComments((c) => c && { ...c, done: c.total }));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read once per document
  }, [tab, doc]);
  // A picked comment is outlined on its page (and scrolled to), on top of any search hits.
  const shown = useMemo(() => {
    if (!picked) return highlights;
    const [x1, y1, x2, y2] = picked.rect;
    const map = new Map(highlights);
    map.set(picked.page, [...(map.get(picked.page) ?? []).map((h) => ({ ...h, current: false })), { x: x1, y: y1, w: x2 - x1, h: y2 - y1, current: true }]);
    return map;
  }, [highlights, picked]);

  // Stable callbacks: a new function each render would restart the reader's page-save
  // debounce and re-render every (memoized) thumbnail.
  const props = useRef(p);
  props.current = p;
  const onPageChange = useCallback((page: number) => {
    pageRef.current = page;
    setBackTo((b) => (b === page ? null : b));
    props.current.onPageChange(page);
  }, []);
  const pick = useCallback((page: number, top?: number) => {
    const a = api.current;
    if (!a) return;
    if (Math.abs(page - a.page) > 1) jumped(a.page);
    a.goTo(page, top);
    if (isPhone()) setPanelOpen(false);
  }, [jumped]);

  const copyPageText = async (page: number) => {
    const text = (await pageText(doc, page - 1).catch(() => "")).trim();
    if (!text) return p.onNotice?.(t.pageTextEmpty);
    copyText(text).then(
      () => p.onNotice?.(t.pageTextCopied(page)),
      () => p.onNotice?.(t.copyFailed),
    );
  };

  // Alt+← / Alt+→: one step through the jumps; false when there is nowhere to go.
  const walkHistory = useCallback((dir: -1 | 1) => {
    const r = walkJumps(jumps.current, api.current?.at() ?? pageRef.current, dir);
    if (!r) return false;
    jumps.current = r.jumps;
    setBackTo(null);
    api.current?.goTo(r.to);
    return true;
  }, []);

  const openSearch = useCallback((text?: string) => {
    if (text) setSearch((s) => ({ ...s, query: text, current: 0 }));
    setPanelOpen(true);
    setTab("search");
    setFocusToken((x) => x + 1);
  }, []);

  // Bookmarks and comments say how many there are, so an empty tab needn't be opened to find out.
  const commentCount = comments && comments.done >= comments.total ? comments.list.length : 0;
  const tabs: [Tab, string][] = [
    ["thumbs", t.tabThumbs],
    ["outline", t.tabOutline],
    ["search", t.tabSearch],
    ["comments", commentCount ? `${t.tabComments} (${commentCount})` : t.tabComments],
    ["marks", marks.length ? `${t.tabBookmarks} (${marks.length})` : t.tabBookmarks],
    ["info", t.tabInfo],
  ];
  // Arrow keys move between the tabs (a tablist is one stop for Tab), Home/End to the ends.
  const onTabsKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const keys = ["ArrowLeft", "ArrowRight", "Home", "End"];
    if (!keys.includes(e.key)) return;
    e.preventDefault();
    const i = tabs.findIndex(([k]) => k === tab);
    const fwd = (e.key === "ArrowRight") !== (document.documentElement.dir === "rtl");
    const next = e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : (i + (fwd ? 1 : -1) + tabs.length) % tabs.length;
    setTab(tabs[next][0]);
    e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
  };

  return (
    <>
      <Reader
        doc={doc}
        docKey={p.docKey}
        name={p.name}
        initialPage={p.initialPage}
        onPageChange={onPageChange}
        onClose={p.onClose}
        panelOpen={panelOpen}
        onPanelToggle={() => setPanelOpen((o) => !o)}
        onFind={openSearch}
        onFindStep={findStep}
        onCopyPageText={copyPageText}
        onCopyText={(text) => (text.trim() ? copyText(text).then(() => p.onNotice?.(t.reflowCopied), () => p.onNotice?.(t.copyFailed)) : p.onNotice?.(t.pageTextEmpty))}
        labels={labels}
        onLinkJump={jumped}
        onHistory={walkHistory}
        onEdit={p.onEdit}
        onConvert={p.onConvert}
        onReveal={p.onReveal}
        onShare={p.onShare}
        onPrint={p.onPrint}
        printClean={printClean}
        onSnapshot={p.onSnapshot}
        onSnapshotMiss={p.onSnapshotMiss}
        tabs={p.tabs}
        bookmarks={markedPages}
        onBookmark={toggleMark}
        onReadAloud={voice ? readAloud : undefined}
        layersKey={layersKey}
        highlights={shown}
        focus={focus}
        controls={api}
        notice={
          sigs.length > 0 && sigBar ? (
            <SignatureBar
              sigs={sigs}
              onClose={() => setSigBar(false)}
              onDetails={() => {
                setPanelOpen(true);
                setTab("info");
              }}
            />
          ) : undefined
        }
        onSearchText={openSearch}
        onSpeakText={voice ? (page, text) => voice.say(page, text) : undefined}
        panel={(a) => {
          return (
            <>
              <div className="sheet-handle phone-only" {...panelDrag} />
              <div className="panel-tabs" role="tablist" aria-label={t.panel} onKeyDown={onTabsKey}>
                {tabs.map(([k, label]) => (
                  <button
                    key={k}
                    role="tab"
                    id={`panel-tab-${k}`}
                    aria-selected={tab === k}
                    aria-controls="panel-body"
                    tabIndex={tab === k ? 0 : -1}
                    onClick={(e) => {
                      setTab(k);
                      e.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" });
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="panel-body" id="panel-body" role="tabpanel" aria-labelledby={`panel-tab-${tab}`}>
                {tab === "thumbs" && <Thumbnails doc={doc} ratio={ratio} current={a.page} shown={a.pages} night={a.night} turn={a.turn} marked={markedPages} labels={labels} onPick={pick} onBookmark={toggleMark} onCopyText={copyPageText} />}
                {tab === "outline" && <OutlinePanel doc={doc} current={a.page} onPick={pick} cache={outline} layouts={layouts.current} labels={labels} />}
                {tab === "comments" && (
                  <CommentsPanel
                    state={comments}
                    selected={picked?.id ?? null}
                    current={a.page}
                    onPick={(c) => {
                      setPicked(c);
                      if (c.page !== a.page) pick(c.page);
                      else if (isPhone()) setPanelOpen(false);
                    }}
                    onEdit={p.onEdit && ((page) => p.onEdit?.({ page, marks: [] }))}
                    onCopy={(text) => copyText(text).then(() => p.onNotice?.(t.commentsCopied), () => p.onNotice?.(t.copyFailed))}
                  />
                )}
                {tab === "info" && <InfoPanel
                    doc={doc}
                    name={p.name}
                    sigs={sigs}
                    onSaveFile={p.onSaveFile}
                    onLayers={() => setLayersKey((k) => k + 1)}
                    onCopy={(text) => copyText(text).then(() => p.onNotice?.(t.infoCopied), () => p.onNotice?.(t.copyFailed))}
                  />}
                {tab === "marks" && marks.length > 0 && (
                  <div className="cm-bar">
                    <span className="cm-count" />
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => copyText(bookmarksText(marks, (n) => t.edPage(pageLabel(labels, n) ?? n))).then(() => p.onNotice?.(t.bookmarksCopied), () => p.onNotice?.(t.copyFailed))}
                      aria-label={t.bookmarksCopy}
                      title={t.bookmarksCopy}
                    >
                      <ClipboardCopy size={ICON.sm} />
                    </button>
                  </div>
                )}
                {tab === "marks" &&
                  (marks.length ? (
                    <ul className="bm-list">
                      {marks.map((b) => (
                        <li key={b.page} className={b.page === a.page ? "current" : undefined}>
                          <button
                            className="bm-go"
                            onClick={() => pick(b.page)}
                            aria-keyshortcuts="Delete"
                            // Delete removes the bookmark, with Undo in the notice.
                            onKeyDown={(e) => {
                              if (e.key !== "Delete" && e.key !== "Backspace") return;
                              e.preventDefault();
                              const before = marks;
                              const next = before.filter((m) => m.page !== b.page);
                              setMarks(next);
                              saveBookmarks(p.docKey, next);
                              const row = e.currentTarget.closest("li");
                              (row?.nextElementSibling ?? row?.previousElementSibling)?.querySelector<HTMLElement>(".bm-go")?.focus();
                              p.onNotice?.(t.bookmarkRemoved(b.page), () => {
                                setMarks(before);
                                saveBookmarks(p.docKey, before);
                              });
                            }}
                          >
                            <span className="bm-page">{t.edPage(pageLabel(labels, b.page) ?? b.page)}</span>
                            {b.label && renaming !== b.page && <span className="bm-label" dir="auto">{b.label}</span>}
                          </button>
                          {renaming === b.page && (
                            <input
                              className="outline-filter bm-rename"
                              dir="auto"
                              autoFocus
                              defaultValue={b.label}
                              maxLength={120}
                              aria-label={t.bookmarkRename}
                              onFocus={(e) => e.currentTarget.select()}
                              // Enter keeps the new name, Escape (or leaving the box) keeps the old one.
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  const next = renameBookmark(marks, b.page, e.currentTarget.value);
                                  setMarks(next);
                                  saveBookmarks(p.docKey, next);
                                  setRenaming(null);
                                } else if (e.key === "Escape") {
                                  e.stopPropagation();
                                  setRenaming(null);
                                }
                              }}
                              onBlur={() => setRenaming(null)}
                            />
                          )}
                          <button className="icon-btn" onClick={() => setRenaming(b.page)} aria-label={t.bookmarkRename} title={t.bookmarkRename}>
                            <Pencil size={ICON.sm} />
                          </button>
                          <button className="icon-btn" onClick={() => toggleMark(b.page)} aria-label={t.bookmarkRemove} title={t.bookmarkRemove}>
                            <X size={ICON.sm} />
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="bm-empty">
                      <BookmarkIcon size={ICON.lg} aria-hidden />
                      {t.bookmarksEmpty}
                    </p>
                  ))}
                {tab === "search" && (
                  <SearchPanel
                    state={search}
                    layouts={layouts.current}
                    focusToken={focusToken}
                    keepHistory={!p.locked}
                    labels={labels}
                    onCopy={() =>
                      copyText(resultsText(search.results, (pg) => layouts.current.get(pg)?.text ?? "", (n) => t.edPage(pageLabel(labels, n) ?? n))).then(
                        () => p.onNotice?.(t.searchCopied),
                        () => p.onNotice?.(t.copyFailed),
                      )
                    }
                    onChange={(patch) => setSearch((s) => ({ ...s, ...patch, current: 0 }))}
                    onPick={(i) => {
                      jumped(pageRef.current);
                      autoHit.current = false;
                      setSearch((s) => ({ ...s, current: i }));
                      if (isPhone()) setPanelOpen(false);
                    }}
                  />
                )}
              </div>
            </>
          );
        }}
      />
      <Presence show={panelOpen}>
        <div className="scrim phone-only" onClick={() => setPanelOpen(false)} />
      </Presence>
      <Presence show={speech.status !== "idle" || !!speech.error}>
        {(speech.status !== "idle" || speech.error) && (
          <div className="speech-bar" role="group" aria-label={t.readAloud}>
            {speech.error ? (
              <span className="speech-msg" role="alert">{speech.error === "no-voice" ? t.speechNoVoice : t.speechFailed}</span>
            ) : (
              <>
                <Volume2 size={ICON.sm} aria-hidden />
                <span className="speech-msg">{t.speechReading(speech.page)}</span>
                {/* Speed, as in a podcast player: each press the next step (from the next paragraph on). */}
                <button
                  className="speech-rate"
                  aria-label={t.speechRate(rate)}
                  title={t.speechRate(rate)}
                  onClick={() => {
                    const next = SPEECH_RATES[(SPEECH_RATES.indexOf(rate as (typeof SPEECH_RATES)[number]) + 1) % SPEECH_RATES.length];
                    saveSpeechRate(next);
                    setRate(next);
                  }}
                >
                  <bdi dir="ltr">{`${rate}×`}</bdi>
                </button>
                <button
                  className="icon-btn"
                  aria-label={speech.status === "paused" ? t.speechResume : t.speechPause}
                  title={speech.status === "paused" ? t.speechResume : t.speechPause}
                  disabled={speech.status === "loading"}
                  onClick={() => (speech.status === "paused" ? voice?.resume() : voice?.pause())}
                >
                  {speech.status === "loading" ? <LoaderCircle size={ICON.sm} className="spin" /> : speech.status === "paused" ? <Play size={ICON.sm} /> : <Pause size={ICON.sm} />}
                </button>
              </>
            )}
            <button
              className="icon-btn"
              aria-label={t.speechStop}
              title={t.speechStop}
              onClick={() => {
                voice?.stop();
                setSpeech((s) => ({ ...s, status: "idle", error: undefined }));
              }}
            >
              <X size={ICON.sm} />
            </button>
          </div>
        )}
      </Presence>
      <Presence show={backTo !== null}>
      {backTo !== null && (
        <button
          type="button"
          className="reader-back-chip"
          onClick={() => {
            api.current?.goTo(backTo);
            setBackTo(null);
          }}
        >
          <Undo2 size={ICON.sm} aria-hidden />
          {t.backToPage(pageLabel(labels, Math.floor(backTo)) ?? Math.floor(backTo))}
        </button>
      )}
      </Presence>
    </>
  );
}
