import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import InfoPanel from "./InfoPanel";
import { SignatureBar } from "./Signatures";
import { checkSignatures, hasSignatures, type SigInfo } from "../sign/verify";
import { Undo2 } from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { useT } from "../i18n";
import { useBack } from "../shell/back";
import { findMatches, pageLayout, type PageLayout } from "../text/search";
import { matchRects } from "./highlight";
import OutlinePanel, { type OutlineCache } from "./OutlinePanel";
import Reader from "./Reader";
import SearchPanel, { type SearchState } from "./SearchPanel";
import Thumbnails from "./Thumbnails";
import type { HighlightRect } from "./PageView";
import { ICON } from "../shell/icons";
import Presence from "../ui/Presence";
import { useSheetDrag } from "../ui/useSheetDrag";
import { startLayout } from "../ui/breakpoints";
import { Bookmark as BookmarkIcon, X, Pause, Play, Volume2, LoaderCircle } from "lucide-react";
import { canSpeak, deviceVoice, narrator, type NarratorStatus } from "./speech";
import { bookmarkLabel, toggleBookmark, type Bookmark } from "./bookmarks";
import { loadBookmarks, saveBookmarks } from "../prefs";
import { pageText } from "../text/search";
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
  onPageChange(page: number): void;
  onClose(): void;
  /** Opens the editor, at `page` (1-based) with `marks` already added. */
  onEdit?(start?: { page: number; marks: Mark[] }): void;
  onConvert?(): void;
  onShare?(): void;
  onPrint?(opts?: { comments?: boolean }): void;
  /** Saves a file kept inside the document (an attachment) next to it. */
  onSaveFile?(name: string, bytes: Uint8Array): void;
  /** A part of a page copied as a picture (saved when it couldn't go on the clipboard). */
  onSnapshot?(png: Uint8Array, page: number, copied: boolean): void;
  onSnapshotMiss?(): void;
  /** The open files as tabs, shown over the reader. */
  tabs?: ReactNode;
};

const isPhone = () => window.matchMedia?.("(max-width: 719px)").matches ?? false;

/** The reader plus its side panel: thumbnails, table of contents and search. */
export default function ReaderScreen(p: Props) {
  const t = useT();
  const { doc } = p;
  // After a jump from the contents, thumbnails or search: the page to go back to.
  const [backTo, setBackTo] = useState<number | null>(null);
  const goRef = useRef<((page: number) => void) | null>(null);
  const pageRef = useRef(p.initialPage ?? 1);
  // Open beside the page on wide screens; phones and upright tablets keep the page whole.
  const [panelOpen, setPanelOpen] = useState(() => startLayout(window.innerWidth).readerPanel);
  const panelDrag = useSheetDrag(() => setPanelOpen(false));
  // On a phone the panel covers the page: back closes it first.
  useBack(panelOpen && isPhone(), () => setPanelOpen(false));
  const [tab, setTab] = useState<Tab>("thumbs");
  const [ratio, setRatio] = useState(1.414);
  const [focusToken, setFocusToken] = useState(0);
  const layouts = useRef(new Map<number, PageLayout>());
  const [layersKey, setLayersKey] = useState(0);
  // The document's digital signatures, checked once per document; the bar can be put away.
  const [sigs, setSigs] = useState<SigInfo[]>([]);
  const [sigBar, setSigBar] = useState(true);
  useEffect(() => {
    let live = true;
    setSigs([]);
    setSigBar(true);
    doc
      .getData()
      .then((bytes) => (hasSignatures(bytes) ? checkSignatures(bytes) : []))
      .then((s) => live && setSigs(s))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [doc]);
  // Read aloud: one narrator per document; it turns the pages as it reads.
  const [speech, setSpeech] = useState<{ status: NarratorStatus; page: number; error?: "no-voice" | "engine-failed" }>({ status: "idle", page: 1 });
  const voice = useMemo(
    () =>
      canSpeak()
        ? narrator({
            pageCount: doc.numPages,
            text: (page) => pageText(doc, page - 1),
            voice: deviceVoice(),
            onPage: (page) => {
              setSpeech((s) => ({ ...s, page }));
              if (pageRef.current !== page) goRef.current?.(page);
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
  const markedPages = useMemo(() => new Set(marks.map((b) => b.page)), [marks]);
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
  const [search, setSearch] = useState<SearchState>({
    query: "",
    exact: false,
    matchCase: false,
    wholeWord: false,
    results: [],
    current: 0,
    scanning: null,
    noText: false,
  });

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
  const { query, exact, matchCase, wholeWord } = search;
  useEffect(() => {
    let cancelled = false;
    const q = query.trim();
    if (!q) {
      setSearch((s) => ({ ...s, results: [], current: 0, scanning: null, noText: false }));
      return;
    }
    const timer = setTimeout(async () => {
      // "No searchable text" only when every page is empty (a cover/title page may be an image).
      let anyText = false;
      const opts = { loose: !exact, caseSensitive: matchCase, wholeWord };
      const found: typeof search.results = [];
      for (let i = 0; i < doc.numPages; i++) {
        if (cancelled) return;
        let layout = layouts.current.get(i);
        if (!layout) {
          layout = await pageLayout(doc, i).catch(() => ({ text: "", boxes: [] }));
          layouts.current.set(i, layout);
        }
        if (layout.text.trim()) anyText = true;
        for (const m of findMatches([layout.text], q, opts)) found.push({ ...m, page: i });
        if (i % 10 === 9 || i === doc.numPages - 1) {
          const done = i + 1;
          const snapshot = [...found];
          if (!cancelled)
            setSearch((s) => ({
              ...s,
              results: snapshot,
              noText: done === doc.numPages && !anyText,
              scanning: done < doc.numPages ? { done, total: doc.numPages } : null,
              current: Math.min(s.current, Math.max(0, snapshot.length - 1)),
            }));
        }
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [doc, query, exact, matchCase, wholeWord]);

  const highlights = useMemo(() => {
    const map = new Map<number, HighlightRect[]>();
    search.results.forEach((m, i) => {
      const layout = layouts.current.get(m.page);
      if (!layout) return;
      const list = map.get(m.page + 1) ?? [];
      list.push(...matchRects(layout, m, i === search.current));
      map.set(m.page + 1, list);
    });
    return map;
  }, [search.results, search.current]);

  const focus = search.results[search.current] ?? null;

  // Whether "Print without comments" makes sense (desktop: Android prints the file as it is).
  const [printClean, setPrintClean] = useState(false);
  const canPrint = !!p.onPrint;
  useEffect(() => {
    setPrintClean(false);
    if (!canPrint || isAndroid()) return;
    let cancelled = false;
    hasComments(doc).then((yes) => !cancelled && setPrintClean(yes), () => {});
    return () => {
      cancelled = true;
    };
  }, [doc, canPrint]);

  // The file's own comments, read once the Comments tab is first opened.
  const [comments, setComments] = useState<CommentsState | null>(null);
  const [picked, setPicked] = useState<Comment | null>(null);
  useEffect(() => {
    if (tab !== "comments" || comments) return;
    let cancelled = false;
    setComments({ list: [], done: 0, total: doc.numPages });
    documentComments(
      doc,
      (found, done) => !cancelled && setComments({ list: [...found], done, total: doc.numPages }),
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
  const api = useRef<{ page: number; goTo(page: number): void } | null>(null);
  const pick = useCallback((page: number) => {
    const a = api.current;
    if (!a) return;
    if (Math.abs(page - a.page) > 1) setBackTo(a.page);
    a.goTo(page);
    if (isPhone()) setPanelOpen(false);
  }, []);

  const openSearch = useCallback(() => {
    setPanelOpen(true);
    setTab("search");
    setFocusToken((x) => x + 1);
  }, []);

  const tabs: [Tab, string][] = [
    ["thumbs", t.tabThumbs],
    ["outline", t.tabOutline],
    ["search", t.tabSearch],
    ["comments", t.tabComments],
    ["marks", t.tabBookmarks],
    ["info", t.tabInfo],
  ];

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
        onEdit={p.onEdit}
        onConvert={p.onConvert}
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
        onSearchText={(text) => {
          setSearch((s) => ({ ...s, query: text, current: 0 }));
          openSearch();
        }}
        onSpeakText={voice ? (page, text) => voice.say(page, text) : undefined}
        panel={(a) => {
          goRef.current = a.goTo;
          api.current = a;
          return (
            <>
              <div className="sheet-handle phone-only" {...panelDrag} />
              <div className="panel-tabs" role="tablist">
                {tabs.map(([k, label]) => (
                  <button
                    key={k}
                    role="tab"
                    aria-selected={tab === k}
                    onClick={(e) => {
                      setTab(k);
                      e.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" });
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="panel-body">
                {tab === "thumbs" && <Thumbnails doc={doc} ratio={ratio} current={a.page} night={a.night} onPick={pick} />}
                {tab === "outline" && <OutlinePanel doc={doc} current={a.page} onPick={pick} cache={outline} layouts={layouts.current} />}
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
                  />
                )}
                {tab === "info" && <InfoPanel doc={doc} name={p.name} sigs={sigs} onSaveFile={p.onSaveFile} onLayers={() => setLayersKey((k) => k + 1)} />}
                {tab === "marks" &&
                  (marks.length ? (
                    <ul className="bm-list">
                      {marks.map((b) => (
                        <li key={b.page} className={b.page === a.page ? "current" : undefined}>
                          <button className="bm-go" onClick={() => pick(b.page)}>
                            <span className="bm-page">{t.edPage(b.page)}</span>
                            {b.label && <span className="bm-label" dir="auto">{b.label}</span>}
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
                    onChange={(patch) => setSearch((s) => ({ ...s, ...patch, current: 0 }))}
                    onPick={(i) => {
                      setBackTo(pageRef.current);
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
            goRef.current?.(backTo);
            setBackTo(null);
          }}
        >
          <Undo2 size={ICON.sm} aria-hidden />
          {t.backToPage(backTo)}
        </button>
      )}
      </Presence>
    </>
  );
}
