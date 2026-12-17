import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { pastedPaths } from "./files/pasted";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { dict, dirFor, LangContext, type Lang, type Strings } from "./i18n";
import { loadLang, loadMotion, loadResume, loadTextScale, loadTheme, resolveTheme, saveLang, saveMotion, saveTextScale, saveTheme, type MotionPref, type ThemePref } from "./prefs";
import { applyTheme, trackLastPress } from "./shell/themeSwitch";
import Layout, { type Route } from "./shell/Layout";
import Home, { type QuickAction } from "./shell/Home";
import ReaderScreen from "./reader/ReaderScreen";
import { printDocument } from "./reader/print";
import { displayName, docKey, folderOf, keepAccess, pickFiles, readDocument, resolveName, setSuffixLanguage, type DocRef } from "./files/docRef";
import { pickFolder, revealOutput, saveOutput } from "./convert/native";
import ConvertScreen from "./convert/ConvertScreen";
import type { Tool } from "./tools/ToolsScreen";
import { OPEN_DOC, TOOL_DROP } from "./shell/events";
import type { EditSource } from "./editor/EditorScreen";
import { pickPdfs } from "./tools/pickPdfs";
import ErrorBoundary from "./shell/ErrorBoundary";
import NotPdfPrompt from "./convert/NotPdfPrompt";
import { skippedText, useConvert } from "./convert/useConvert";
import { fmtOf, targetsFor } from "./convert/formats";
import { asConvertError } from "./convert/errors";
import { openPdf, PdfError, type PdfErrorCode } from "./pdf/openPdf";
import { RecentStore, type RecentItem } from "./files/recent";
import { cachedText } from "./files/searchAll";
import { addTab, closeTab, type Tab } from "./files/tabs";
import DocTabs from "./reader/DocTabs";
import { pageText } from "./text/search";
import { appKV } from "./files/kv";
import { toastKind, type ToastKind } from "./shell/toast";
import Toast from "./shell/ToastSlip";
import Presence from "./ui/Presence";
import { haptic } from "./ui/haptic";
import RecentList from "./shell/RecentList";
import PasswordPrompt from "./reader/PasswordPrompt";
import { invoke } from "@tauri-apps/api/core";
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
const EditorScreen = lazy(() => import("./editor/EditorScreen"));
const ToolsScreen = lazy(() => import("./tools/ToolsScreen"));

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
  // `tries` counts wrong passwords, so each new miss selects the field again.
  const [locked, setLocked] = useState<{ ref: DocRef; wrong: boolean; tries?: number } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const conv = useConvert();
  const updates = useUpdates();
  const [notPdf, setNotPdf] = useState<{ ref: DocRef; name: string; busy: boolean; progress?: number } | null>(null);
  const openAsPdfAbort = useRef<AbortController | null>(null);
  const [edit, setEdit] = useState<{ src: EditSource; from: Route } | null>(null);
  const recentStore = useMemo(() => new RecentStore(appKV()), []);
  // The text of recent files, for searching inside all of them (read once a session, at most 300 pages each).
  const recentText = useMemo(
    () =>
      cachedText(async (item) => {
        const doc = await openPdf(await readDocument(item.ref)).catch(() => null);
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
  const [recent, setRecent] = useState<RecentItem[]>([]);
  const refreshRecent = useCallback(() => recentStore.list().then(setRecent).catch(() => {}), [recentStore]);
  useEffect(() => {
    refreshRecent();
  }, [refreshRecent]);
  const t = dict[lang];

  useEffect(() => {
    const html = document.documentElement;
    html.lang = lang;
    html.dir = dirFor(lang);
  }, [lang]);
  // The window's title says where you are (the editor sets its own, with a mark for unsaved changes).
  useEffect(() => {
    if (route === "editor") return;
    const place = route === "reader" && open ? open.name : route === "tools" ? t.navTools : route === "convert" ? t.navConvert : null;
    document.title = place ? `${place} — ${t.appName}` : t.appName;
  }, [t, open, route]);

  useEffect(() => trackLastPress(), []);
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
  const showToast = useCallback((msg: string | null, undo?: () => void, kind?: ToastKind) => {
    setToast(msg);
    setToastUndo(undo ? () => undo : null);
    setToastSaid(kind);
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

  const openDocument = useCallback(
    async (ref: DocRef, password?: string, temp?: { name: string }) => {
      // Only the latest open wins: a slow file opened earlier must not replace a newer one.
      const seq = ++openSeq.current;
      const stale = () => seq !== openSeq.current;
      setOpening(seq);
      try {
        const bytes = await readDocument(ref);
        const doc = await openPdf(bytes, password);
        if (stale()) {
          doc.loadingTask.destroy().catch(() => {});
          return;
        }
        // Android URIs are often opaque: ask the system for the file's real name, then the PDF's title.
        const real = ref.kind === "uri" ? await resolveName(ref) : undefined;
        const title =
          ref.kind === "uri" && !/\.pdf$/i.test(real ?? "")
            ? await doc.getMetadata().then((m) => (m.info as { Title?: string } | undefined)?.Title).catch(() => undefined)
            : undefined;
        const name = temp?.name ?? (real && /\.pdf$/i.test(real) ? real : displayName(ref, title));
        // A converted temporary PDF (opened from a non-PDF) doesn't go into Recent.
        const item = temp ? null : await recentStore.touch(ref, name, doc.numPages).catch(() => null);
        if (!temp) refreshRecent();
        const prev = openRef.current;
        const initialPage = loadResume() ? Math.min(item?.lastPage ?? 1, doc.numPages) : 1;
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
        if (item) {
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
        }
        go("reader");
        prev?.doc.loadingTask.destroy().catch(() => {});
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
          setLocked((l) => ({ ref, wrong: code === "wrong-password", tries: (l?.tries ?? 0) + 1 }));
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
    [t, recentStore, refreshRecent, go, showToast],
  );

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
  const latest = useRef({ openDocument, t, handleFiles, route, onShortcut });
  latest.current = { openDocument, t, handleFiles, route, onShortcut };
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
      ({ uris, view, shortcut }) => {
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
    if (a === "edit") {
      const [ref] = await pickPdfs(false);
      if (ref) editDocument(ref);
      return;
    }
    setToolStart((s) => ({ tool: a, n: (s?.n ?? 0) + 1 }));
    go("tools");
  };

  const editDocument = async (ref: DocRef, name?: string, start?: EditSource["start"]) => {
    try {
      const bytes = await readDocument(ref);
      const pdf = await (await import("./tools/pages")).loadPdf(bytes); // refuses protected files early
      setEdit({ src: { ref, name: name ?? (await resolveName(ref)), bytes, pdf, start }, from: route === "editor" ? "tools" : route });
      go("editor");
    } catch (e) {
      showToast(t.convertErrors[asConvertError(e, "bad-input").code]);
    }
  };

  // Saved under the key of the document the reader shows: by the time a closing reader
  // flushes its page, `openRef` may already be null or point at the next document.
  const onPageChange = useCallback(
    (key: string, page: number) => {
      const cur = openRef.current;
      if (cur?.key === key) cur.initialPage = page; // coming back to the reader resumes here
      recentStore.setLastPage(key, page).catch(() => {});
    },
    [recentStore],
  );
  // Files closed in this session, newest last: Ctrl+Shift+T opens the last one again (as a browser does).
  const closed = useRef<DocRef[]>([]);
  const onClose = useCallback(() => {
    const prev = openRef.current;
    if (prev && !prev.locked) closed.current = [...closed.current.filter((r) => docKey(r) !== prev.key), prev.ref].slice(-10);
    // Closing a file that has other tabs open shows the next one instead of going Home.
    if (prev) {
      const { tabs: rest, next } = closeTab(tabsRef.current, prev.key, prev.key);
      setTabs(rest);
      if (next) return void openDocument(next.ref);
    }
    openRef.current = null;
    setOpen(null);
    go("home");
    prev?.doc.loadingTask.destroy().catch(() => {});
    refreshRecent();
  }, [refreshRecent, go, openDocument]);

  // App-wide keys (desktop): Ctrl+O opens a file anywhere; in the reader Ctrl+W closes the file
  // and Ctrl+Tab / Ctrl+PageDown (Shift or PageUp: back) moves between the open files.
  const appKeys = useRef({ onPick, onClose, route, tabs, open, openDocument });
  appKeys.current = { onPick, onClose, route, tabs, open, openDocument };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.defaultPrevented) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      const k = appKeys.current;
      if (e.code === "KeyO" && !e.shiftKey) {
        e.preventDefault();
        k.onPick();
      } else if (e.code === "KeyT" && e.shiftKey && k.route !== "editor" && closed.current.length) {
        e.preventDefault();
        const ref = closed.current.pop()!;
        k.openDocument(ref);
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
        readerAvailable={!!open}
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
          />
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
                onStar={(item) => recentStore.setStarred(item.key, !item.starred).then(refreshRecent, () => showToast(t.recentFailed))}
                items={recent}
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
      <Presence show={!!locked} modal>
      {locked && (
        <PasswordPrompt
          name={displayName(locked.ref)}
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
            action={toastUndo ? { label: t.edUndo, run: toastUndo } : undefined}
            onDismiss={dismissToast}
          />
        )}
      </Presence>
    </LangContext.Provider>
  );
}
