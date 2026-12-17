// Small UI preferences kept in localStorage (language, theme, conversion choices).
import type { Lang } from "./i18n";

export type ThemePref = "light" | "dark" | "system";

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, v: string) {
  try {
    localStorage.setItem(key, v);
  } catch {
    /* storage unavailable: the preference is simply not remembered */
  }
}

/** The saved language; on first run, Arabic when the system speaks Arabic. */
export function loadLang(systemLang = typeof navigator !== "undefined" ? navigator.language : ""): Lang {
  const v = read("waraq.lang");
  if (v === "ar" || v === "en") return v;
  return /^ar([-_]|$)/i.test(systemLang) ? "ar" : "en";
}
export const saveLang = (l: Lang) => write("waraq.lang", l);

export function loadTheme(): ThemePref {
  const v = read("waraq.theme");
  return v === "light" || v === "system" ? v : "dark";
}
export const saveTheme = (t: ThemePref) => write("waraq.theme", t);

/** The text view's size, as a multiple of the base text size (1 when never set). */
export function loadReflowSize(): number {
  const n = Number(read("waraq.reflowSize"));
  return Number.isFinite(n) && n >= 0.5 && n <= 3 ? n : 1;
}
export const saveReflowSize = (n: number) => write("waraq.reflowSize", String(n));

/** Whether a file opens at the page last read (on by default) or at its first page. */
export const loadResume = (): boolean => read("waraq.resume") !== "off";
export const saveResume = (on: boolean) => write("waraq.resume", on ? "on" : "off");

/** Recent files: by when they were opened (with date headings) or by name. */
export const loadRecentSort = (): "recent" | "name" => (read("waraq.recentSort") === "name" ? "name" : "recent");
export const saveRecentSort = (s: "recent" | "name") => write("waraq.recentSort", s);

/** The reader's page thumbnails: small (more pages in view) or large. */
export const loadThumbSize = (): "small" | "large" => (read("waraq.thumbSize") === "large" ? "large" : "small");
export const saveThumbSize = (s: "small" | "large") => write("waraq.thumbSize", s);

/** The text view's line spacing and column width. */
export type ReflowLayout = { spacing: "tight" | "normal" | "loose"; width: "narrow" | "wide" };
export function loadReflowLayout(): ReflowLayout {
  const o = loadToolOpts("reflow", { spacing: "normal", width: "wide" });
  return {
    spacing: o.spacing === "tight" || o.spacing === "loose" ? o.spacing : "normal",
    width: o.width === "narrow" ? "narrow" : "wide",
  };
}
export const saveReflowLayout = (l: ReflowLayout) => saveToolOpts("reflow", l);

export function resolveTheme(t: ThemePref): "light" | "dark" {
  if (t !== "system") return t;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

// Updates: automatic daily check (on by default) and when the last automatic check ran.
export const loadAutoUpdate = (): boolean => read("waraq.autoUpdate") !== "off";
export const saveAutoUpdate = (on: boolean) => write("waraq.autoUpdate", on ? "on" : "off");
export function loadLastUpdateCheck(): number | null {
  const n = Number(read("waraq.lastUpdateCheck"));
  return Number.isFinite(n) && n > 0 ? n : null;
}
export const saveLastUpdateCheck = (t: number) => write("waraq.lastUpdateCheck", String(t));

// Conversion (desktop): "use the built-in engine" instead of LibreOffice, and the chosen output folder.
export const loadOfficeDeclined = (): boolean => read("waraq.officeDeclined") === "yes";
export const saveOfficeDeclined = (v: boolean) => write("waraq.officeDeclined", v ? "yes" : "no");
export const loadSaveFolder = (): string | null => read("waraq.saveFolder") || null;
export const saveSaveFolder = (dir: string | null) => write("waraq.saveFolder", dir ?? "");

// Reader: the zoom (a fit mode or a scale), view mode and reading direction each document was last read in (newest 50 documents).
/** `cover`: in two-page view the first page stands alone like a book's cover (the default); false pairs 1–2. */
export type DocView = { view?: "continuous" | "single" | "spread"; rtl?: boolean; fit?: "width" | "page"; zoom?: number; cover?: boolean; at?: [page: number, place: number] };
const DOC_VIEWS = "waraq.docViews";
const DOC_VIEWS_MAX = 50;
function docViews(): [string, DocView][] {
  try {
    const v = JSON.parse(read(DOC_VIEWS) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
export const loadDocView = (key: string): DocView => docViews().find(([k]) => k === key)?.[1] ?? {};
export function saveDocView(key: string, v: DocView) {
  const rest = docViews().filter(([k]) => k !== key);
  write(DOC_VIEWS, JSON.stringify([[key, v], ...rest].slice(0, DOC_VIEWS_MAX)));
}

// Reader: the page tone (kept across documents and restarts) and how night pages look.
// "auto" follows the app: night pages while the app is dark. `sepiaLevel` is the sepia warmth.
export type PageTone = "day" | "night" | "sepia" | "contrast" | "auto";
/** `lastTone`: the coloured tone the N key switches to from plain pages (the one last chosen). */
export type NightPrefs = { tone: PageTone; level: 0 | 1 | 2; warm: boolean; sepiaLevel: 0 | 1 | 2; lastTone: "night" | "sepia" | "contrast" };
export function loadNightPrefs(): NightPrefs {
  let v: Partial<NightPrefs> = {};
  try {
    v = JSON.parse(read("waraq.night") ?? "{}") ?? {};
  } catch {
    /* a damaged value: the defaults */
  }
  const tone = (["day", "night", "sepia", "contrast", "auto"] as const).find((t) => t === v.tone) ?? "day";
  const level = v.level === 0 || v.level === 2 ? v.level : 1;
  const sepiaLevel = v.sepiaLevel === 0 || v.sepiaLevel === 2 ? v.sepiaLevel : 1;
  const lastTone = (["night", "sepia", "contrast"] as const).find((t) => t === v.lastTone) ?? "night";
  return { tone, level, warm: v.warm === true, sepiaLevel, lastTone };
}
export const saveNightPrefs = (p: NightPrefs) => write("waraq.night", JSON.stringify(p));

// Conversion: the paper new PDFs are laid out on (documents and images). Margins stay the default.
export type Paper = "A4" | "A4-landscape" | "Letter" | "Letter-landscape";
export const PAPERS: Paper[] = ["A4", "A4-landscape", "Letter", "Letter-landscape"];
export function loadPaper(): Paper {
  const v = read("waraq.paper") as Paper | null;
  return v && PAPERS.includes(v) ? v : "A4";
}
export const savePaper = (p: Paper) => write("waraq.paper", p);
/** "Letter-landscape" → { size: "Letter", landscape: true }. */
export const paperPage = (p: Paper) => ({ size: p.startsWith("Letter") ? ("Letter" as const) : ("A4" as const), landscape: p.endsWith("-landscape") });

// Reader bookmarks, per document (the most recent documents first, a few hundred at most).
const BOOKMARKS = "waraq.bookmarks";
const BOOKMARKS_MAX = 300;
type StoredBookmark = { page: number; label: string };
function allBookmarks(): [string, StoredBookmark[]][] {
  try {
    const v = JSON.parse(read(BOOKMARKS) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
export const loadBookmarks = (key: string): StoredBookmark[] => allBookmarks().find(([k]) => k === key)?.[1] ?? [];
export function saveBookmarks(key: string, list: StoredBookmark[]) {
  const rest = allBookmarks().filter(([k]) => k !== key);
  write(BOOKMARKS, JSON.stringify((list.length ? [[key, list], ...rest] : rest).slice(0, BOOKMARKS_MAX)));
}

// Reader: the last few searches, offered again when the search box is empty.
export const SEARCH_HISTORY_MAX = 5;
export function loadSearchHistory(): string[] {
  try {
    const v = JSON.parse(read("waraq.searches") ?? "[]");
    return Array.isArray(v) ? v.filter((q): q is string => typeof q === "string").slice(0, SEARCH_HISTORY_MAX) : [];
  } catch {
    return [];
  }
}
export const saveSearchHistory = (list: string[]) => write("waraq.searches", JSON.stringify(list.slice(0, SEARCH_HISTORY_MAX)));
export const clearSearchHistory = () => write("waraq.searches", "[]");

// Read aloud: how fast the voice speaks (1 = the engine's normal speed).
export const SPEECH_RATES = [0.75, 1, 1.25, 1.5] as const;
export function loadSpeechRate(): number {
  const v = Number(read("waraq.speechRate"));
  return (SPEECH_RATES as readonly number[]).includes(v) ? v : 1;
}
export const saveSpeechRate = (r: number) => write("waraq.speechRate", String(r));

// Reader: the auto scroll speed last used (1 slow … 4 fast).
export function loadAutoScrollSpeed(): number {
  const v = Number(read("waraq.autoScroll"));
  return Number.isInteger(v) && v >= 1 && v <= 4 ? v : 1;
}
export const saveAutoScrollSpeed = (v: number) => write("waraq.autoScroll", String(v));

// Convert: the format last chosen for each kind of file ("docx" → "pdf").
export function loadTargets(): Record<string, string> {
  try {
    const v = JSON.parse(read("waraq.targets") ?? "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, string>) : {};
  } catch {
    return {};
  }
}
export const saveTarget = (fmt: string, target: string) => write("waraq.targets", JSON.stringify({ ...loadTargets(), [fmt]: target }));

// Display: text size (the whole app scales with the root font size) and motion.
export const TEXT_SCALES = [0.9, 1, 1.15, 1.3] as const;
export function loadTextScale(): number {
  const v = Number(read("waraq.textScale"));
  return (TEXT_SCALES as readonly number[]).includes(v) ? v : 1;
}
export const saveTextScale = (s: number) => write("waraq.textScale", String(s));
export type MotionPref = "system" | "reduce";
export const loadMotion = (): MotionPref => (read("waraq.motion") === "reduce" ? "reduce" : "system");
export const saveMotion = (m: MotionPref) => write("waraq.motion", m);

// Reader side panel: the tab last shown, and (wide screens only) whether it was open.
const PANEL_TABS = ["thumbs", "outline", "search", "comments", "marks", "info"] as const;
export type PanelTab = (typeof PANEL_TABS)[number];
export function loadPanelTab(): PanelTab {
  const v = read("waraq.panelTab");
  // Search opens by its own key (Ctrl+F); starting on an empty search tab says nothing.
  return (PANEL_TABS as readonly string[]).includes(v ?? "") && v !== "search" ? (v as PanelTab) : "thumbs";
}
export const savePanelTab = (tab: PanelTab) => write("waraq.panelTab", tab);
export function loadPanelOpen(fallback: boolean): boolean {
  const v = read("waraq.panelOpen");
  return v === "1" ? true : v === "0" ? false : fallback;
}
export const savePanelOpen = (open: boolean) => write("waraq.panelOpen", open ? "1" : "0");

/**
 * A tool's last settings (watermark text, page-number position…), so the next run starts from them.
 * Only keys of `fallback` with a value of the same type are taken: an old or damaged entry can't
 * hand the tool something it doesn't expect.
 */
export function loadToolOpts<T extends Record<string, unknown>>(tool: string, fallback: T): T {
  let saved: unknown;
  try {
    saved = JSON.parse(read(`waraq.tool.${tool}`) ?? "null");
  } catch {
    return fallback;
  }
  if (!saved || typeof saved !== "object") return fallback;
  const out: Record<string, unknown> = { ...fallback };
  for (const k of Object.keys(fallback)) {
    const v = (saved as Record<string, unknown>)[k];
    if (v !== undefined && typeof v === typeof fallback[k]) out[k] = v;
  }
  return out as T;
}
export const saveToolOpts = (tool: string, opts: Record<string, unknown>) => write(`waraq.tool.${tool}`, JSON.stringify(opts));

// Reader: the search options (literal, match case, whole word) carry over to the next file.
export type SearchOptions = { exact: boolean; matchCase: boolean; wholeWord: boolean };
export function loadSearchOptions(): SearchOptions {
  const o = loadToolOpts("search", { exact: false, matchCase: false, wholeWord: false });
  return { exact: o.exact, matchCase: o.matchCase, wholeWord: o.wholeWord };
}
export const saveSearchOptions = (o: SearchOptions) => saveToolOpts("search", o);

/**
 * A copy of the Recent list, read synchronously so Home shows it in its first paint; the settings
 * store (read through IPC) answers a moment later and replaces it. Entries that don't look like
 * Recent items are left out.
 */
export type RecentSnapshotItem = { key: string; name: string; ref: { kind: "path"; path: string } | { kind: "uri"; uri: string }; openedAt: number; lastPage: number };
export function loadRecentSnapshot<T extends RecentSnapshotItem>(): T[] {
  try {
    const v: unknown = JSON.parse(read("waraq.recentSnapshot") ?? "[]");
    if (!Array.isArray(v)) return [];
    return v.filter(
      (i): i is T =>
        !!i &&
        typeof i.key === "string" &&
        typeof i.name === "string" &&
        typeof i.openedAt === "number" &&
        typeof i.lastPage === "number" &&
        ((i.ref?.kind === "path" && typeof i.ref.path === "string") || (i.ref?.kind === "uri" && typeof i.ref.uri === "string")),
    );
  } catch {
    return [];
  }
}
export const saveRecentSnapshot = (items: readonly RecentSnapshotItem[]) => write("waraq.recentSnapshot", JSON.stringify(items));
