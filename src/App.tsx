import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { pastedPaths } from "./files/pasted";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { dict, dirFor, LangContext, type Lang, type Strings } from "./i18n";
import { loadLang, loadMotion, loadRecentSnapshot, loadResume, loadSaveFolder, loadTextScale, loadTheme, resolveTheme, saveRecentSnapshot, saveLang, saveMotion, saveTextScale, saveTheme, type MotionPref, type ThemePref } from "./prefs";
import { applyTheme, trackLastPress } from "./shell/themeSwitch";
import Layout, { type Route } from "./shell/Layout";
import Home, { type QuickAction } from "./shell/Home";
import { printDocument } from "./reader/print";
import { displayName, docKey, folderOf, keepAccess, pickFiles, pruneCopies, readEarly, readShownOr, resolveName, setShownDocument, setSuffixLanguage, takeDocument, type DocRef } from "./files/docRef";
import { pickFolder, revealOutput, saveOutput } from "./convert/native";
import type { Tool } from "./tools/ToolsScreen";
import { OPEN_DOC, TOOL_DROP } from "./shell/events";
import type { EditSource } from "./editor/EditorScreen";
import type { Rich } from "./write/engine";
import { dueBetween, loadDue } from "./notes/reminders";
import { pickPdfs } from "./tools/pickPdfs";
import ErrorBoundary from "./shell/ErrorBoundary";
import NotPdfPrompt from "./convert/NotPdfPrompt";
import { skippedText, useConvert } from "./convert/useConvert";
import { fmtOf, targetsFor } from "./convert/formats";
import { asConvertError } from "./convert/errors";
import { queueSummary } from "./convert/queue";
import { openPdf, PdfError, type PdfErrorCode } from "./pdf/openPdf";
import { findEntry, RecentStore, type RecentItem } from "./files/recent";
import { cachedText } from "./files/searchAll";
import { addTab, closeTab, type Tab } from "./files/tabs";
import DocTabs from "./reader/DocTabs";
import { pageText } from "./text/search";
import { appKV } from "./files/kv";
import { toastKind, type ToastKind } from "./shell/toast";
import Toast from "./shell/ToastSlip";
import Presence from "./ui/Presence";
import { haptic } from "./ui/haptic";
import { prefetch } from "./ui/idle";
import { sectionUsed, usedSections } from "./shell/sections";
import { useSecureScreen } from "./ui/secureScreen";
import RecentList from "./shell/RecentList";
import PasswordPrompt from "./reader/PasswordPrompt";
import { invoke } from "@tauri-apps/api/core";
import { FileUp } from "lucide-react";
import { ICON } from "./shell/icons";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { isAndroid } from "./platform";
import { incomingTaker, type Incoming } from "./files/incoming";
import { useUpdates } from "./update/useUpdates";
import { BACK_DIALOG, BACK_ROUTE, useBack } from "./shell/back";

const inTauri = () => "__TAURI_INTERNALS__" in window;

/** Desktop: a folder the user picks, and the PDFs in it (and below it) as Recent-like items to search. */
async function folderPdfs(): Promise<{ name: string; items: RecentItem[] } | null> {
  const dir = await pickFolder();
  if (!dir) return null;
  const paths = await invoke<string[]>("list_pdfs", { dir });
  const items = paths.map((path): RecentItem => {
    const ref: DocRef = { kind: "path", path };
    return { key: docKey(ref), name: path.split(/[\\/]/).pop() ?? path, ref, openedAt: 0, lastPage: 1 };
  });
  return { name: dir.split(/[\\/]/).filter(Boolean).pop() ?? dir, items };
}

// The editor and the tools are big (fontkit, pdf-lib) and not needed to show Home: load them on first use.
const loadEditor = () => import("./editor/EditorScreen");
const loadTools = () => import("./tools/ToolsScreen");
const EditorScreen = lazy(loadEditor);
const ToolsScreen = lazy(loadTools);
// The reader and the convert screen are not needed for Home either. The reader's code is fetched
// while a file is being read and opened, so opening a file waits for nothing more than before.
const loadReader = () => import("./reader/ReaderScreen");
const loadConvert = () => import("./convert/ConvertScreen");
const loadNotes = () => import("./notes/NotesScreen");
const loadDocs = () => import("./docs/DocsScreen");
const loadScan = () => import("./scan/ScanSheet");
const NotesScreen = lazy(loadNotes);
const DocsScreen = lazy(loadDocs);
const ScanSheet = lazy(loadScan);
const ReaderScreen = lazy(loadReader);
const ConvertScreen = lazy(loadConvert);
/** What a section needs before it shows: its code, and for the notes and documents their list. */
const READY: Partial<Record<Route, () => Promise<unknown>>> = {
  reader: loadReader,
  convert: loadConvert,
  tools: loadTools,
  editor: loadEditor,
  notes: () => Promise.all([loadNotes(), import("./notes/store").then((m) => m.notesStore().load())]),
  docs: () => Promise.all([loadDocs(), import("./docs/store").then((m) => m.docsStore().load())]),
};
/** How long after launch the sections used before are made ready. */
const SECTIONS_MS = 2000;
/** Starts loading a screen's code as soon as the user heads for it (hover, focus, touch). */
const intentFor = (r: Route | QuickAction) => {
  if (r === "tools" || r === "merge" || r === "compress") void loadTools().catch(() => {});
  else if (r === "editor" || r === "edit") void loadEditor().catch(() => {});
  else if (r === "convert") void loadConvert().catch(() => {});
  else if (r === "reader") void loadReader().catch(() => {});
  else if (r === "notes") void loadNotes().catch(() => {});
  else if (r === "docs") void loadDocs().catch(() => {});
  else if (r === "scan") void loadScan().catch(() => {});
};

// id: one per open, so reopening the same file gets a fresh reader (no stale search text).
type OpenDoc = { id: number; ref: DocRef; key: string; name: string; doc: PDFDocumentProxy; initialPage: number; locked?: boolean };

export function errorText(t: Strings, code: PdfErrorCode): string {
  const map: Record<PdfErrorCode, keyof Strings["errors"]> = {
    "not-a-pdf": "notAPdf",
    "password-required": "passwordRequired",
    "wrong-password": "wrongPassword",
    "file-missing": "fileMissing",
    "read-failed": "readFailed",
    "too-large": "tooLarge",
  };
  return t.errors[map[code]];
}

/** How long the reader has been open before the editor's code is fetched in the background. */
const EDITOR_PREFETCH_MS = 4000;

/** How long after opening a file the Recent thumbnail and the scan check start. */
const AFTER_OPEN_MS = 1500;

export default function App() {
  const [lang, setLangState] = useState<Lang>(loadLang);
  const [theme, setThemeState] = useState<ThemePref>(loadTheme);
  // Text size scales the whole app (every size is in rem); "Reduce motion" calms it like the OS setting.
  const [display, setDisplay] = useState(() => ({ textScale: loadTextScale(), motion: loadMotion() }));
  useEffect(() => {
    const root = document.documentElement;
    root.style.fontSize = display.textScale === 1 ? "" : `${display.textScale * 100}%`;
    if (display.motion === "reduce") root.dataset.motion = "reduce";
    else delete root.dataset.motion;
  }, [display]);
  const onDisplay = useCallback((change: Partial<{ textScale: number; motion: MotionPref }>) => {
    if (change.textScale !== undefined) saveTextScale(change.textScale);
    if (change.motion !== undefined) saveMotion(change.motion);
    setDisplay((d) => ({ ...d, ...change }));
  }, []);
  const [route, setRoute] = useState<Route>("home");
  // A tool picked from Home's quick actions; the Tools screen opens straight into it.
  const [toolStart, setToolStart] = useState<{ tool: Tool; n: number } | null>(null);
  const [open, setOpen] = useState<OpenDoc | null>(null);
  // The files opened this session, as tabs (only the one shown is loaded).
  const [tabs, setTabs] = useState<Tab[]>([]);
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;
  const openRef = useRef<OpenDoc | null>(null);
  const openSeq = useRef(0);
  // The open in progress (its openSeq): a big file takes a moment, and Home alone looks like nothing happened.
  const [opening, setOpening] = useState<number | null>(null);
  // The name of the file being opened, when known up front (from Recent): shown if it takes a while.
  const [openingName, setOpeningName] = useState<string | null>(null);
  useEffect(() => {
    if (opening === null) setOpeningName(null);
  }, [opening]);
  const [toast, setToast] = useState<string | null>(null);
  // An optional Undo for the current toast (removing a Recent entry).
  const [toastUndo, setToastUndo] = useState<(() => void) | null>(null);
  const [toastSaid, setToastSaid] = useState<ToastKind | undefined>(undefined);
  // The toast's button says Undo unless the caller names it (a finished conversion: "Show").
  const [toastLabel, setToastLabel] = useState<string | undefined>(undefined);
  // `tries` counts wrong passwords, so each new miss selects the field again.
  const [locked, setLocked] = useState<{ ref: DocRef; wrong: boolean; tries?: number; name?: string } | null>(null);
  // Android: no screenshots or recent-apps preview of a file opened with a password (or of its password, shown).
  useSecureScreen(!!open?.locked || !!locked);
  const [dragOver, setDragOver] = useState(false);
  const conv = useConvert();
  const updates = useUpdates();
  const [notPdf, setNotPdf] = useState<{ ref: DocRef; name: string; busy: boolean; progress?: number } | null>(null);
  const openAsPdfAbort = useRef<AbortController | null>(null);
  // A note to open (its reminder was tapped), a note on its way to Docs, and the scanner.
  const [noteId, setNoteId] = useState<string | null>(null);
  const [toDocs, setToDocs] = useState<{ title: string; doc: Rich } | null>(null);
  const [scanning, setScanning] = useState(false);
  const [edit, setEdit] = useState<{ src: EditSource; from: Route } | null>(null);
  const recentStore = useMemo(() => new RecentStore(appKV()), []);
  // The text of recent files, for searching inside all of them (read once a session, at most 300 pages each).
  const recentText = useMemo(
    () =>
      cachedText(async (item) => {
        const doc = await openPdf(await readShownOr(item.ref), undefined, { owned: true }).catch(() => null);
        if (!doc) return null;
        try {
          const pages: string[] = [];
          for (let i = 0; i < Math.min(doc.numPages, 300); i++) pages.push(await pageText(doc, i).catch(() => ""));
          return pages;
        } finally {
          await doc.loadingTask.destroy().catch(() => {});
        }
      }),
    [],
  );
  // Home shows the last known list at once; the store's answer (through IPC) replaces it.
  const [recent, setRecent] = useState<RecentItem[]>(loadRecentSnapshot<RecentItem>);
  const refreshRecent = useCallback(
    () =>
      recentStore
        .list()
        .then((items) => {
          setRecent(items);
          saveRecentSnapshot(items);
        })
        .catch(() => {}),
    [recentStore],
  );
  useEffect(() => {
    refreshRecent();
    // Android: private copies of files that left Recent in an earlier run go.
    if (isAndroid()) recentStore.list().then((items) => pruneCopies(items.map((i) => i.ref)), () => {});
  }, [refreshRecent, recentStore]);
  const t = dict[lang];

  useEffect(() => {
    const html = document.documentElement;
    html.lang = lang;
    html.dir = dirFor(lang);
  }, [lang]);
  // The window's title says where you are (the editor sets its own, with a mark for unsaved changes).
  useEffect(() => {
    if (route === "editor") return;
    const place = route === "reader" && open ? open.name : route === "tools" ? t.navTools : route === "convert" ? t.navConvert : route === "notes" ? t.navNotes : route === "docs" ? t.navDocs : null;
    document.title = place ? `${place} — ${t.appName}` : t.appName;
  }, [t, open, route]);

  useEffect(() => trackLastPress(), []);
  useEffect(() => {
    const doc = open?.doc;
    setShownDocument(open?.ref ?? null, doc && (() => doc.getData()));
  }, [open]);
  // The sections used before are made ready once the app is quiet, one at a time: they open at once.
  useEffect(() => {
    let stop = () => {};
    const next = ([name, ...rest]: string[], after: number) => {
      const load = READY[name as Route];
      if (load) stop = prefetch(() => load().finally(() => next(rest, 0)), after);
      else if (rest.length) next(rest, after);
    };
    next(usedSections(), SECTIONS_MS);
    return () => stop();
  }, []);
  useEffect(() => {
    if (route !== "home") sectionUsed(route);
  }, [route]);
  // Reading a file, Edit is one tap away: its code loads once the pages are up and the app is quiet.
  useEffect(() => (route === "reader" ? prefetch(loadEditor, EDITOR_PREFETCH_MS) : undefined), [route]);
  // In the editor, what saving needs loads while the user works, so the first Save doesn't wait for
  // it: the text shaper (fontkit, ~700 KB) and the default font files written into the PDF.
  useEffect(
    () =>
      route === "editor"
        ? prefetch(() => Promise.all([import("@pdf-lib/fontkit"), import("./editor/fonts").then((m) => m.editorFonts())]), EDITOR_PREFETCH_MS)
        : undefined,
    [route],
  );
  const themeApplied = useRef(false);
  useEffect(() => {
    // The first apply is instant (boot.js already painted it); later changes grow from the press point.
    void applyTheme(resolveTheme(theme), { instant: !themeApplied.current });
    themeApplied.current = true;
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    // Nobody pressed anything when the OS flips: the circle grows from the centre.
    const onOs = () => void applyTheme(resolveTheme(theme), { from: { x: innerWidth / 2, y: innerHeight / 2 } });
    mq?.addEventListener("change", onOs);
    return () => mq?.removeEventListener("change", onOs);
  }, [theme]);

  // The toast runs its own timer (it pauses while hovered); this is how it goes away.
  const dismissToast = useCallback(() => setToast(null), []);
  useEffect(() => {
    if (!toast) setToastUndo(null);
  }, [toast]);
  /** Every toast goes through here, so an Undo never stays on an unrelated message. */
  const showToast = useCallback((msg: string | null, undo?: () => void, kind?: ToastKind, label?: string) => {
    setToast(msg);
    setToastUndo(undo ? () => undo : null);
    setToastSaid(kind);
    setToastLabel(label);
  }, []);
  // Ctrl+Z (⌘Z) runs the Undo of the message on screen, outside the editor and text fields: a removal
  // from Recent or a cleared list comes back from the keyboard, without reaching for the button.
  const undoRef = useRef<{ run: (() => void) | null; isUndo: boolean }>({ run: null, isUndo: false });
  undoRef.current = { run: toastUndo, isUndo: !toastLabel };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.code !== "KeyZ" || e.defaultPrevented) return;
      const { run, isUndo } = undoRef.current;
      if (!run || !isUndo || routeRef.current === "editor") return;
      if ((e.target as HTMLElement | null)?.closest?.("input, textarea, [contenteditable]")) return;
      e.preventDefault();
      setToast(null);
      run();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Route changes go through `go`: leaving the editor with unsaved changes asks first
  // (the editor registers the guard), and leaving it drops its copy of the file.
  const routeRef = useRef(route);
  routeRef.current = route;
  const leaveGuard = useRef<((go: () => void) => void) | null>(null);
  const go = useCallback((r: Route) => {
    const leaving = routeRef.current === "editor" && r !== "editor";
    const run = () => {
      if (leaving) setEdit(null);
      setRoute(r);
    };
    const guard = leaving ? leaveGuard.current : null;
    if (guard) guard(run);
    else run();
  }, []);

  // Desktop: the file shown before the current one stays loaded while it is still a tab, so switching
  // back to it (the usual back-and-forth between two files) shows it at once instead of reading and
  // parsing it again. Phones keep only the file shown (pdf.js memory matters there).
  const parked = useRef<OpenDoc | null>(null);
  /** Puts the file being replaced aside if it is still a tab, else closes it (and any file parked before). */
  const park = useCallback((prev: OpenDoc | null) => {
    const old = parked.current;
    const keep = prev && !isAndroid() && tabsRef.current.some((tab) => tab.key === prev.key) ? prev : null;
    parked.current = keep;
    if (old && old !== keep) old.doc.loadingTask.destroy().catch(() => {});
    if (prev && prev !== keep) prev.doc.loadingTask.destroy().catch(() => {});
  }, []);
  /** A tab went away: its parked copy goes too. */
  const unpark = useCallback((key: string) => {
    if (parked.current?.key !== key) return;
    parked.current.doc.loadingTask.destroy().catch(() => {});
    parked.current = null;
  }, []);

  // A tab dropped to make room for a new one takes its parked file with it.
  useEffect(() => {
    const key = parked.current?.key;
    if (key && !tabs.some((tab) => tab.key === key)) unpark(key);
  }, [tabs, unpark]);

  const openDocument = useCallback(
    async (ref: DocRef, password?: string, temp?: { name: string }) => {
      // Only the latest open wins: a slow file opened earlier must not replace a newer one.
      const seq = ++openSeq.current;
      const stale = () => seq !== openSeq.current;
      void loadReader().catch(() => {});
      const back = parked.current;
      if (back && !password && !temp && back.key === docKey(ref)) {
        parked.current = null;
        const prev = openRef.current;
        openRef.current = { ...back, id: seq };
        setOpen(openRef.current);
        setLocked(null);
        go("reader");
        park(prev);
        recentStore.touch(back.ref, back.name, back.doc.numPages).then(refreshRecent, () => {});
        return;
      }
      setOpening(seq);
      // Work that doesn't need the parsed file runs while it is read and parsed: the Android name
      // lookup (a round trip to the system) and reading Recent for the page to resume at.
      const realName = ref.kind === "uri" ? resolveName(ref).catch(() => undefined) : undefined;
      const known = temp ? null : recentStore.list().catch(() => [] as RecentItem[]);
      try {
        const doc = await openPdf(await takeDocument(ref), password, { owned: true });
        if (stale()) {
          doc.loadingTask.destroy().catch(() => {});
          return;
        }
        // Android URIs are often opaque: ask the system for the file's real name, then the PDF's title.
        const real = await realName;
        const title =
          ref.kind === "uri" && !/\.pdf$/i.test(real ?? "")
            ? await doc.getMetadata().then((m) => (m.info as { Title?: string } | undefined)?.Title).catch(() => undefined)
            : undefined;
        const name = temp?.name ?? (real && /\.pdf$/i.test(real) ? real : displayName(ref, title));
        const prev = openRef.current;
        const lastPage = known ? findEntry(await known, ref, name)?.lastPage : undefined;
        const initialPage = loadResume() ? Math.min(lastPage ?? 1, doc.numPages) : 1;
        // A converted temporary PDF (opened from a non-PDF) doesn't go into Recent. The write runs
        // behind the reader: the file shows without waiting for the settings store.
        const touched = temp ? Promise.resolve(null) : recentStore.touch(ref, name, doc.numPages).catch(() => null);
        if (!temp) touched.then(refreshRecent);
        if (stale()) {
          doc.loadingTask.destroy().catch(() => {});
          return;
        }
        openRef.current = { id: seq, ref, key: docKey(ref), name, doc, initialPage, locked: !!password };
        setOpen(openRef.current);
        if (!temp) setTabs((ts) => addTab(ts, { key: docKey(ref), ref, name }, docKey(ref)));
        setLocked(null);
        // Page 1 as a small picture for Recent; a password-protected file keeps the plain icon.
        // Side work waits until the first pages are drawn, so it doesn't slow the opening down.
        const later = (f: () => void) => setTimeout(() => !stale() && f(), AFTER_OPEN_MS);
        touched.then((item) => {
          if (!item) return;
          const key = item.key;
          const fp = doc.fingerprints[0] ?? undefined;
          if (password) recentStore.setLocked(key).then(refreshRecent).catch(() => {});
          else if (!item.thumb || !fp || item.thumbOf !== fp)
            later(() =>
              import("./shell/thumb")
                .then(({ firstPageThumb }) => firstPageThumb(doc))
                .then((url) => recentStore.setThumb(key, url, fp))
                .then(refreshRecent)
                .catch(() => {}),
            );
        });
        go("reader");
        park(prev);
        // Say up front when there's no text to search or copy (a scan).
        later(() =>
          import("./pdf/scanned")
            .then((m) => m.looksScanned(doc))
            .then((scan) => scan && !stale() && showToast(t.scannedNotice), () => {}),
        );
      } catch (e) {
        if (stale()) return;
        const code = e instanceof PdfError ? e.code : "read-failed";
        if (code === "password-required" || code === "wrong-password") {
          // An Android address has no name in it: ask the system, so the prompt names the real file.
          const name = ref.kind === "uri" ? await resolveName(ref).catch(() => undefined) : undefined;
          if (stale()) return;
          setLocked((l) => ({ ref, wrong: code === "wrong-password", tries: (l?.tries ?? 0) + 1, name: name ?? l?.name }));
          return;
        }
        if (code === "file-missing") {
          // A file that moved leaves Recent; Undo puts it back (a drive that comes back later).
          const gone = (await recentStore.list().catch(() => [])).find((i) => i.key === docKey(ref));
          await recentStore.remove(docKey(ref)).then(refreshRecent, () => {});
          if (gone) return showToast(`${errorText(t, code)} ${t.recentGone}`, () => recentStore.restore(gone).then(refreshRecent, () => {}), "error");
        }
        showToast(errorText(t, code));
      } finally {
        setOpening((o) => (o === seq ? null : o));
      }
    },
    [t, recentStore, refreshRecent, go, showToast, park],
  );

  // Stops waiting for the file being opened: the open still running becomes stale and is dropped.
  const cancelOpening = useCallback(() => {
    openSeq.current++;
    setOpening(null);
  }, []);
  // The Cancel shows only once an open has taken a few seconds (a quick open never offers it).
  const [slowOpen, setSlowOpen] = useState(false);
  useEffect(() => {
    setSlowOpen(false);
    if (opening === null) return;
    const id = setTimeout(() => setSlowOpen(true), 3000);
    return () => clearTimeout(id);
  }, [opening]);
  useEffect(() => {
    if (opening === null) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector('[aria-modal="true"]') && cancelOpening();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [opening, cancelOpening]);

  // Browser preview: ?open=/fixtures/arabic-book.pdf
  const devOpened = useRef(false);
  useEffect(() => {
    if (!import.meta.env.DEV || devOpened.current) return;
    devOpened.current = true;
    const q = new URLSearchParams(location.search).get("open");
    if (q) openDocument({ kind: "path", path: `dev:${q}` });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Desktop: the PDF Windows launched us with, files from a second launch, and drag-and-drop.
  // Registered once; the latest openDocument/strings are read through a ref.
  // Files from the picker, a drop or a launch: PDFs open; other files go to the converter.
  const handleFiles = useCallback(
    async (refs: DocRef[], toQueue: boolean) => {
      if (!refs.length) return;
      // One file to show: a newer request wins even while this one's name is still being looked up.
      const seq = !toQueue && refs.length === 1 ? ++openSeq.current : null;
      if (seq !== null) {
        setOpening(seq);
        openAsPdfAbort.current?.abort();
        setNotPdf(null);
      }
      const named = await Promise.all(refs.map(async (ref) => ({ ref, name: await resolveName(ref) }))).finally(() =>
        setOpening((o) => (o === seq ? null : o)),
      );
      if (seq !== null && seq !== openSeq.current) return;
      if (!toQueue && named.length === 1 && /\.pdf$/i.test(named[0].name)) return openDocument(named[0].ref);
      // Several PDFs open as tabs: the last one is shown, the others load when picked.
      if (!toQueue && named.length > 1 && named.every((f) => /\.pdf$/i.test(f.name))) {
        const last = named[named.length - 1];
        setTabs((ts) => named.slice(0, -1).reduce((acc, f) => addTab(acc, { key: docKey(f.ref), ref: f.ref, name: f.name }, docKey(last.ref)), ts));
        return openDocument(last.ref);
      }
      if (!toQueue && named.length === 1) {
        // Unknown types can't be read or converted: say so instead of offering choices that fail.
        if (!fmtOf(named[0].name)) return showToast(skippedText(t, [{ name: named[0].name, unknown: true }]));
        // "Read it as a PDF" converts it first: that code (and the engines) loads while the sheet is read.
        void import("./convert/openAsPdf").catch(() => {});
        return setNotPdf({ ...named[0], busy: false });
      }
      const skipped = await conv.add(refs);
      if (skipped.length) showToast(skippedText(t, skipped));
      go("convert");
    },
    [openDocument, conv, t, go, showToast],
  );

  // Browser preview only: window.__waraqQueue(["/fixtures/office/sample.docx"]) queues dev files,
  // Ctrl+V of copied file paths opens them (or queues them on the Convert screen), as a drop would.
  useEffect(() => {
    if (isAndroid() || route === "editor") return;
    const on = (e: ClipboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.("input, textarea, [contenteditable]")) return;
      const paths = pastedPaths(e.clipboardData?.getData("text/plain") ?? "");
      if (!paths.length) return;
      e.preventDefault();
      handleFiles(
        paths.map((path) => ({ kind: "path", path })),
        route === "convert",
      );
    };
    window.addEventListener("paste", on);
    return () => window.removeEventListener("paste", on);
  }, [route, handleFiles]);
  // A tool's finished PDF opens here, in the reader ("Open in Waraq" in its results).
  useEffect(() => {
    const on = (e: Event) => openDocument((e as CustomEvent<DocRef>).detail);
    window.addEventListener(OPEN_DOC, on);
    return () => window.removeEventListener(OPEN_DOC, on);
  }, [openDocument]);
  // window.__waraqOpen([...]) opens them as if picked together.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const w = window as unknown as { __waraqQueue: unknown; __waraqOpen: unknown };
    const refs = (paths: string[]): DocRef[] => paths.map((p) => ({ kind: "path", path: `dev:${p}` }));
    w.__waraqQueue = (paths: string[]) => handleFiles(refs(paths), true);
    w.__waraqOpen = (paths: string[]) => handleFiles(refs(paths), false);
  }, [handleFiles]);

  // Launcher shortcuts (Android): open a file, the last one, or the converter.
  const onShortcut = async (which: "open" | "last" | "convert") => {
    if (which === "convert") return go("convert");
    if (which === "last") {
      const [last] = await recentStore.list().catch(() => []);
      if (last) return openDocument(last.ref);
    }
    const [ref] = await pickPdfs(false);
    if (ref) openDocument(ref);
  };
  const openNote = useCallback(
    (id: string) => {
      setNoteId(id);
      go("notes");
    },
    [go],
  );
  // Computers: a note's reminder shows as a message while the app is open (phones use the system's alarms).
  useEffect(() => {
    if (isAndroid()) return;
    let last = Date.now();
    const id = setInterval(() => {
      const now = Date.now();
      const due = dueBetween(loadDue(), last, now);
      last = now;
      if (due.length) showToast(t.reminderNow(due[0].title), () => openNote(due[0].id), "info", t.reminderOpen);
    }, 20_000);
    return () => clearInterval(id);
  }, [t, showToast, openNote]);
  const latest = useRef({ openDocument, t, handleFiles, route, onShortcut, openNote });
  latest.current = { openDocument, t, handleFiles, route, onShortcut, openNote };
  useEffect(() => {
    if (!inTauri()) return;
    let alive = true;
    const offs: (() => void)[] = [];
    // Desktop: files from the command line, a second launch or macOS "Open" wait in a native queue
    // until taken, so one sent before this listener existed isn't lost. Several PDFs open as tabs.
    const takePending = () =>
      invoke<string[]>("take_pending_files")
        .then((paths) => {
          if (alive && paths.length) latest.current.handleFiles(paths.map((path) => ({ kind: "path", path })), false);
        })
        .catch(() => {});
    // Android: files from "Open with" / "Share", at launch and whenever we come back to the front.
    const takeIncoming = incomingTaker(
      () => invoke<Incoming>("android_incoming"),
      ({ uris, view, shortcut, note }) => {
        if (note) return alive && latest.current.openNote(note);
        if (shortcut) return alive && latest.current.onShortcut(shortcut);
        const { handleFiles, route } = latest.current;
        // "Open with" always shows the file; only a shared one joins an open conversion list.
        if (alive) handleFiles(keepAccess(uris.map((uri) => ({ kind: "uri", uri }))), !view && route === "convert");
      },
    );
    const onVisible = () => {
      if (document.visibilityState === "visible") takeIncoming();
    };
    if (isAndroid()) {
      // The plugin announces a file opened while we run; coming back to the front is a second chance.
      window.addEventListener("waraq-incoming", takeIncoming);
      document.addEventListener("visibilitychange", onVisible);
      offs.push(() => {
        window.removeEventListener("waraq-incoming", takeIncoming);
        document.removeEventListener("visibilitychange", onVisible);
      });
      takeIncoming();
    }
    listen("open-file", takePending).then((off) => {
      if (alive) offs.push(off);
      else off();
      takePending(); // anything that arrived before the listener
    });
    getCurrentWebview()
      .onDragDropEvent((e) => {
        const p = e.payload;
        if (p.type === "enter" || p.type === "over") setDragOver(true);
        else if (p.type === "leave") setDragOver(false);
        else if (p.type === "drop") {
          setDragOver(false);
          const { handleFiles, route } = latest.current;
          // A tool waiting for its file (its drop zone is on screen) takes the drop.
          if (route === "tools" && document.querySelector(".tools .dropzone")) {
            window.dispatchEvent(new CustomEvent(TOOL_DROP, { detail: p.paths.map((path) => ({ kind: "path", path })) }));
            return;
          }
          handleFiles(
            p.paths.map((path) => ({ kind: "path", path })),
            route === "convert",
          );
        }
      })
      .then((off) => (alive ? offs.push(off) : off()))
      .catch(() => {});
    return () => {
      alive = false;
      offs.forEach((off) => off());
    };
  }, []);

  // A batch that ends while you are on another screen says so, with a way back to its results.
  const converting = conv.queue.running || conv.queue.jobs.some((j) => j.state === "running");
  const wasConverting = useRef(false);
  useEffect(() => {
    const ended = wasConverting.current && !converting;
    wasConverting.current = converting;
    if (!ended || routeRef.current === "convert") return;
    const s = queueSummary(conv.queue.jobs);
    if (s.done + s.failed === 0) return;
    showToast(t.convertDoneElsewhere(s.done, s.failed), () => go("convert"), s.failed ? "error" : "success", t.convertShow);
  }, [converting, conv.queue.jobs, t, go, showToast]);

  // Output file names use the app's language ("report (مدمج).pdf").
  useEffect(() => setSuffixLanguage(t.suffixWords, t.partWord), [t]);

  const langCtx = useMemo(
    () => ({
      lang,
      setLang: (l: Lang) => {
        saveLang(l);
        setLangState(l);
      },
    }),
    [lang],
  );

  const onPick = async () => handleFiles(await pickFiles(true).catch(() => []), false);

  const onOpenAsPdf = async () => {
    if (!notPdf) return;
    setNotPdf({ ...notPdf, busy: true });
    // Made before the (first-time) chunk load, so Cancel during that load counts too.
    const ctl = (openAsPdfAbort.current = new AbortController());
    try {
      const { openAsPdf } = await import("./convert/openAsPdf");
      if (ctl.signal.aborted) return;
      const out = await openAsPdf(notPdf.ref, notPdf.name, !!conv.office?.installed, ctl.signal, (p) =>
        setNotPdf((n) => n && { ...n, progress: p }),
      );
      if (ctl.signal.aborted) return;
      setNotPdf(null);
      await openDocument({ kind: "path", path: out.path }, undefined, { name: out.name });
    } catch (e) {
      setNotPdf(null);
      if (ctl.signal.aborted) return;
      showToast(t.convertErrors[asConvertError(e).code]);
    } finally {
      if (openAsPdfAbort.current === ctl) openAsPdfAbort.current = null;
    }
  };

  // The editor works on its own copy of the bytes; protected files are refused before it opens.
  const onQuick = async (a: QuickAction) => {
    if (a === "convert") return go("convert");
    if (a === "scan") return setScanning(true);
    if (a === "edit") {
      const [ref] = await pickPdfs(false);
      if (ref) editDocument(ref);
      return;
    }
    setToolStart((s) => ({ tool: a, n: (s?.n ?? 0) + 1 }));
    go("tools");
  };

  const editDocument = async (ref: DocRef, name?: string, start?: EditSource["start"]) => {
    // The editor's code loads while the file is read and checked, not after.
    void loadEditor().catch(() => {});
    // A big file takes a moment to read: the same "Loading…" card as opening one, so the tap isn't lost.
    const seq = ++openSeq.current;
    setOpening(seq);
    if (name) setOpeningName(name);
    try {
      // The file open in the reader comes from pdf.js's copy, not from disk again.
      const bytes = await readShownOr(ref);
      const pdf = await (await import("./tools/pages")).loadPdf(bytes); // refuses protected files early
      const named = name ?? (await resolveName(ref));
      if (seq !== openSeq.current) return;
      setEdit({ src: { ref, name: named, bytes, pdf, start }, from: route === "editor" ? "tools" : route });
      go("editor");
    } catch (e) {
      if (seq !== openSeq.current) return;
      const code = asConvertError(e, "bad-input").code;
      // A locked file can't be edited: say how to get an editable copy, not only that it is locked.
      showToast(code === "protected" ? t.editProtected : t.convertErrors[code], undefined, "error");
    } finally {
      setOpening((o) => (o === seq ? null : o));
    }
  };

  // Saved under the key of the document the reader shows: by the time a closing reader
  // flushes its page, `openRef` may already be null or point at the next document.
  const onPageChange = useCallback(
    (key: string, page: number) => {
      const cur = openRef.current;
      if (cur?.key === key) cur.initialPage = page; // coming back to the reader resumes here
      if (parked.current?.key === key) parked.current.initialPage = page; // its last page, flushed as it was put aside
      recentStore.setLastPage(key, page).catch(() => {});
    },
    [recentStore],
  );
  // Files closed in this session, newest last: Ctrl+Shift+T opens the last one again (as a browser does).
  const closed = useRef<DocRef[]>([]);
  // The file closed last: Home puts the focus back on its row in Recent.
  const focusOnHome = useRef<string | null>(null);
  const onClose = useCallback(() => {
    const prev = openRef.current;
    if (prev && !prev.locked) closed.current = [...closed.current.filter((r) => docKey(r) !== prev.key), prev.ref].slice(-10);
    // Closing a file that has other tabs open shows the next one instead of going Home.
    if (prev) {
      const { tabs: rest, next } = closeTab(tabsRef.current, prev.key, prev.key);
      // Now, not at the next render: the closed file must not be put aside as a tab.
      tabsRef.current = rest;
      setTabs(rest);
      if (next) return void openDocument(next.ref);
    }
    openRef.current = null;
    setOpen(null);
    focusOnHome.current = prev?.key ?? null;
    go("home");
    prev?.doc.loadingTask.destroy().catch(() => {});
    if (parked.current) unpark(parked.current.key);
    refreshRecent();
  }, [refreshRecent, go, openDocument, unpark]);

  // App-wide keys (desktop): Ctrl+O opens a file anywhere; in the reader Ctrl+W closes the file
  // and Ctrl+Tab / Ctrl+PageDown (Shift or PageUp: back) moves between the open files.
  const appKeys = useRef({ onPick, onClose, route, tabs, open, openDocument, showToast, t });
  appKeys.current = { onPick, onClose, route, tabs, open, openDocument, showToast, t };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.defaultPrevented) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      const k = appKeys.current;
      if (e.code === "KeyO" && !e.shiftKey) {
        e.preventDefault();
        k.onPick();
      } else if (e.code === "KeyT" && e.shiftKey && k.route !== "editor") {
        e.preventDefault();
        const ref = closed.current.pop();
        // Nothing closed yet this session: say so, rather than a key that seems dead.
        if (ref) k.openDocument(ref);
        else k.showToast(k.t.nothingToReopen);
      } else if (k.route === "reader" && k.open && e.code === "KeyW") {
        e.preventDefault();
        k.onClose();
      } else if (k.route === "reader" && k.open && k.tabs.length > 1 && (e.key === "Tab" || e.key === "PageDown" || e.key === "PageUp")) {
        e.preventDefault();
        const back = e.key === "PageUp" || (e.key === "Tab" && e.shiftKey);
        const i = k.tabs.findIndex((x) => x.key === k.open!.key);
        const next = k.tabs[(i + (back ? -1 : 1) + k.tabs.length) % k.tabs.length];
        if (next && next.key !== k.open.key) k.openDocument(next.ref);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Android back: the reader closes like its close button; other screens go back to Home.
  // The editor handles back itself (it asks before dropping unsaved changes).
  useBack(route !== "home" && route !== "editor", () => (route === "reader" ? onClose() : go("home")), BACK_ROUTE);
  useBack(!!locked, () => setLocked(null), BACK_DIALOG);

  return (
    <LangContext.Provider value={langCtx}>
      <Layout
        route={route}
        onRoute={go}
        onIntent={intentFor}
        readerAvailable={!!open}
        converting={converting}
        updates={updates}
        office={isAndroid() || !inTauri() ? null : conv.office}
        onGetOffice={() => {
          conv.askOffice();
          go("convert");
        }}
        display={display}
        onDisplay={onDisplay}
        onClearRecent={
          recent.length
            ? () =>
                recentStore.clear().then(
                  (old) => {
                    refreshRecent();
                    showToast(t.recentCleared, () => recentStore.restoreAll(old).then(refreshRecent, () => showToast(t.recentFailed)));
                  },
                  () => showToast(t.recentFailed),
                )
            : undefined
        }
        theme={theme}
        onTheme={(v) => {
          haptic();
          saveTheme(v);
          setThemeState(v);
        }}
      >
        <ErrorBoundary t={t} resetKey={route} onHome={() => setRoute("home")}>
        {/* Keyed by route: each screen arrives with its own short entrance (motion.css .screen). */}
        <div className="screen" data-route={route} key={route}>
        <Suspense
          fallback={
            <div className="screen-skeleton" role="status" aria-label={t.loading}>
              <i />
              <i />
              <i />
              <i />
            </div>
          }
        >
        {route === "editor" && edit ? (
          <EditorScreen
            key={edit.src.name + edit.src.bytes.length}
            src={edit.src}
            onToast={showToast}
            leaveGuard={leaveGuard}
            onClose={() => {
              setRoute(edit.from === "reader" && !open ? "home" : edit.from);
              setEdit(null);
            }}
          />
        ) : route === "tools" ? (
          <ToolsScreen
            key={toolStart?.n ?? 0}
            initialTool={toolStart?.tool}
            onToast={showToast}
            onEdit={(ref) => editDocument(ref)}
            current={open ? { ref: open.ref, name: open.name } : null}
          />
        ) : route === "convert" ? (
          <ConvertScreen
            api={conv}
            dragOver={dragOver}
            onToast={showToast}
            // A PDF result opens in Waraq's own reader.
            onOpenPdf={(out) => openDocument(out.uri ? { kind: "uri", uri: out.uri } : { kind: "path", path: out.path }, undefined, { name: out.name })}
            onUnlock={() => {
              setToolStart((s) => ({ tool: "protect", n: (s?.n ?? 0) + 1 }));
              go("tools");
            }}
          />
        ) : route === "notes" ? (
          <NotesScreen
            onToast={showToast}
            openId={noteId}
            onOpened={() => setNoteId(null)}
            onToDocs={(title, doc) => {
              setToDocs({ title, doc });
              go("docs");
            }}
          />
        ) : route === "docs" ? (
          <DocsScreen onToast={showToast} incoming={toDocs} onTaken={() => setToDocs(null)} />
        ) : route === "reader" && open ? (
          <ReaderScreen
            key={open.id}
            doc={open.doc}
            docKey={open.key}
            name={open.name}
            initialPage={open.initialPage}
            locked={open.locked}
            onPageChange={(page) => onPageChange(open.key, page)}
            onClose={onClose}
            tabs={
              tabs.length > 1 && (
                <DocTabs
                  tabs={tabs}
                  active={open.key}
                  onPick={(tab) => openDocument(tab.ref)}
                  onClose={(tab) => {
                    if (tab.key === open.key) return onClose();
                    unpark(tab.key);
                    setTabs((ts) => closeTab(ts, tab.key, open.key).tabs);
                  }}
                />
              )
            }
            onEdit={(start) => editDocument(open.ref, open.name, start && { page: start.page - 1, marks: start.marks })}
            onReveal={
              open.ref.kind === "path" && !open.ref.path.startsWith("dev:")
                ? () => open.ref.kind === "path" && revealOutput({ path: open.ref.path, name: open.name }).catch(() => showToast(t.actionFailed))
                : undefined
            }
            onConvert={async () => {
              const skipped = await conv.add([open.ref]);
              if (skipped.length) showToast(skippedText(t, skipped));
              go("convert");
            }}
            onPrint={(opts) => {
              showToast(t.printPreparing);
              printDocument(open.doc, open.ref, open.name, undefined, opts).then(
                () => showToast(null),
                () => showToast(t.printFailed),
              );
            }}
            onSaveFile={(name, bytes) =>
              saveOutput(bytes, name, folderOf(open.ref), "application/octet-stream").then(
                (s: { label?: string; name: string }) => showToast(t.attachmentSaved(s.label ?? s.name)),
                () => showToast(t.saveFailed),
              )
            }
            onSnapshot={(png, page, copied) => {
              if (copied) return showToast(t.snapCopied);
              // Where pictures can't go on the clipboard (Android), the part is saved as a file.
              const base = open.name.replace(/\.pdf$/i, "");
              saveOutput(png, t.snapName(base, page), folderOf(open.ref), "image/png").then(
                (s: { label?: string; name: string }) => showToast(t.attachmentSaved(s.label ?? s.name)),
                () => showToast(t.saveFailed),
              );
            }}
            onSnapshotMiss={() => showToast(t.snapMissed)}
            onNotice={showToast}
            onShare={
              open.ref.kind === "uri"
                ? () => invoke("android_share", { uri: (open.ref as { uri: string }).uri, mime: "application/pdf" }).catch(() => showToast(t.actionFailed))
                : undefined
            }
          />
        ) : (
          <Home
            onOpen={onPick}
            onQuick={onQuick}
            onIntent={intentFor}
            hasUpdate={["available", "permission", "failed"].includes(updates.state.status)}
            dragOver={dragOver}
            recent={
              <RecentList
                textOf={recentText}
                onOpenAt={(item, page) =>
                  // A file from a searched folder may not be in Recent yet: add it, then open it at the hit.
                  recentStore
                    .touch(item.ref, item.name)
                    .then(() => recentStore.setLastPage(item.key, page))
                    .finally(() => openDocument(item.ref))
                }
                folderFiles={!isAndroid() && inTauri() ? folderPdfs : undefined}
                onNotice={showToast}
                takeFocusKey={() => {
                  const key = focusOnHome.current;
                  focusOnHome.current = null;
                  return key;
                }}
                onStar={(item) => recentStore.setStarred(item.key, !item.starred).then(refreshRecent, () => showToast(t.recentFailed))}
                items={recent}
                onPress={(item) => readEarly(item.ref)}
                onOpen={(item) => {
                  setOpeningName(item.name);
                  openDocument(item.ref);
                }}
                onReveal={
                  !isAndroid() && inTauri()
                    ? (item) => item.ref.kind === "path" && revealOutput({ path: item.ref.path, name: item.name }).catch(() => showToast(t.actionFailed))
                    : undefined
                }
                onRemove={(item) => {
                  haptic();
                  recentStore.remove(item.key).then(
                    () => {
                      refreshRecent();
                      showToast(t.recentRemoved(item.name), () => {
                        showToast(null);
                        recentStore.restore(item).then(refreshRecent, () => showToast(t.recentFailed));
                      });
                    },
                    () => showToast(t.recentFailed),
                  );
                }}
              />
            }
          />
        )}
        </Suspense>
        </div>
        </ErrorBoundary>
      </Layout>
      {scanning && (
        <Suspense fallback={null}>
          <ScanSheet
            onClose={() => setScanning(false)}
            onDone={async (pages) => {
              const { scanPdf } = await import("./scan/toPdf");
              const stamp = new Date().toLocaleString("sv-SE").slice(0, 16).replace(":", ".");
              const s = await saveOutput(await scanPdf(pages), `${t.scanName} ${stamp}.pdf`, loadSaveFolder() ?? "", "application/pdf");
              setScanning(false);
              await openDocument(s.uri ? { kind: "uri", uri: s.uri } : { kind: "path", path: s.path });
            }}
          />
        </Suspense>
      )}
      <Presence show={!!locked} modal>
      {locked && (
        <PasswordPrompt
          name={locked.name ?? displayName(locked.ref)}
          wrong={locked.wrong}
          tries={locked.tries ?? 0}
          onSubmit={(pw) => openDocument(locked.ref, pw)}
          onCancel={() => setLocked(null)}
        />
      )}
      </Presence>
      <Presence show={!!notPdf} modal>
      {notPdf && (
        <NotPdfPrompt
          name={notPdf.name}
          busy={notPdf.busy}
          progress={notPdf.progress}
          canOpen={(() => {
            const f = fmtOf(notPdf.name);
            return !!f && targetsFor(f, isAndroid() ? "android" : "desktop").includes("pdf");
          })()}
          onConvert={async () => {
            // One file, chosen from this dialog: convert it straight away (to PDF, its first target).
            const ref = notPdf.ref;
            setNotPdf(null);
            const skipped = await conv.add([ref], { start: true });
            if (skipped.length) showToast(skippedText(t, skipped));
            go("convert");
          }}
          onOpen={onOpenAsPdf}
          onCancel={() => {
            openAsPdfAbort.current?.abort();
            setNotPdf(null);
          }}
        />
      )}
      </Presence>
      {/* Elsewhere than Home and Convert (which light up their own drop zone), say what a drop will do. */}
      <Presence show={dragOver && route !== "home" && route !== "convert"}>
        <div className="drop-overlay" aria-hidden>
          <FileUp size={ICON.xl} />
          <span>{route === "tools" && document.querySelector(".tools .dropzone") ? t.dropToTool : t.dropHere}</span>
        </div>
      </Presence>
      <Presence show={opening !== null}>
        <div className="opening" role="status">
          {/* On a card of its own: over a busy screen (Recent, a page) the words must not mix with it. */}
          <div className="opening-card">
            <span className="opening-spin" aria-hidden />
            <span>{t.loading}</span>
            {openingName && (
              <span className="opening-name" dir="auto">
                {openingName}
              </span>
            )}
            {/* A file that takes long (a huge scan, a slow drive) can be given up on; it appears after a moment. */}
            {slowOpen && (
              <button type="button" className="btn btn-ghost btn-sm opening-cancel" onClick={cancelOpening}>
                {t.cancel}
              </button>
            )}
          </div>
        </div>
      </Presence>
      <Presence show={!!toast}>
        {toast && (
          // Keyed by the message: a new message replaces the old one with a fresh entrance.
          <Toast
            key={toast}
            msg={toast}
            kind={toastKind(toast, t, toastSaid)}
            action={toastUndo ? { label: toastLabel ?? t.edUndo, run: toastUndo } : undefined}
            onDismiss={dismissToast}
          />
        )}
      </Presence>
    </LangContext.Provider>
  );
}
