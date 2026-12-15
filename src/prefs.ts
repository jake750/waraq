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
export type DocView = { view?: "continuous" | "single" | "spread"; rtl?: boolean; fit?: "width" | "page"; zoom?: number };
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
export type NightPrefs = { tone: PageTone; level: 0 | 1 | 2; warm: boolean; sepiaLevel: 0 | 1 | 2 };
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
  return { tone, level, warm: v.warm === true, sepiaLevel };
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
