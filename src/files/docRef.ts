import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { fmtOf, nameWithType, OPENABLE_EXTS, sniffFmt } from "../convert/formats";
import { PdfError } from "../pdf/openPdf";

/** Where a document lives: a filesystem path (desktop) or an Android content URI. */
export type DocRef = { kind: "path"; path: string } | { kind: "uri"; uri: string };

export const docKey = (ref: DocRef): string => (ref.kind === "path" ? ref.path : ref.uri);

export function toDocRef(picked: string): DocRef {
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(picked) ? { kind: "uri", uri: picked } : { kind: "path", path: picked };
}

export function docName(ref: DocRef): string {
  const raw = docKey(ref);
  const last = raw.split(/[\\/]/).pop() ?? raw;
  // A desktop path is the name itself: "a%20b.pdf" or "a:b" there are literal characters.
  if (ref.kind === "path") return last;
  try {
    // Content URIs percent-encode the display name (and often prefix it with "primary:" etc.)
    return decodeURIComponent(last).split(/[:/]/).pop() || last;
  } catch {
    return last;
  }
}

/**
 * The name shown to the user. Some Android providers hand out opaque URIs
 * ("document:1000000070"); then the PDF's own title is the best name we have.
 */
export function displayName(ref: DocRef, title?: string): string {
  const name = docName(ref);
  if (ref.kind === "path" || /\.pdf$/i.test(name)) return name;
  return title?.trim() || "Document.pdf";
}

export async function readDocument(ref: DocRef): Promise<Uint8Array> {
  try {
    // Browser preview only (npm run dev): "dev:/fixtures/x.pdf" is fetched from the Vite server.
    if (import.meta.env.DEV && ref.kind === "path" && ref.path.startsWith("dev:")) {
      const res = await fetch(ref.path.slice(4));
      if (!res.ok || res.headers.get("content-type")?.includes("text/html")) throw new Error("file-missing");
      return new Uint8Array(await res.arrayBuffer());
    }
    if (ref.kind === "path") {
      const buf = await invoke<ArrayBuffer>("read_file", { path: ref.path });
      return new Uint8Array(buf);
    }
    try {
      // Android only (a content:// URI): the fs plugin is registered there alone.
      const { readFile } = await import("@tauri-apps/plugin-fs");
      return await readFile(ref.uri);
    } catch (e) {
      // Android: the picker's grant ended with the last session; read the private copy kept for Recent.
      const copy = await invoke<string | null>("android_recent_copy", { uri: ref.uri }).catch(() => null);
      if (!copy) throw e;
      return new Uint8Array(await invoke<ArrayBuffer>("read_file", { path: copy }));
    }
  } catch (e) {
    const s = String(e);
    throw new PdfError(s.includes("file-missing") ? "file-missing" : s.includes("too-large") ? "too-large" : "read-failed");
  }
}

// A file pressed in Recent starts reading at once: the click lands when the finger or button comes
// up, a tenth of a second or more later, and a big file's read is then already under way.
let early: { key: string; bytes: Promise<Uint8Array>; timer: ReturnType<typeof setTimeout> } | null = null;
/** Bytes read early are dropped after this long if the file wasn't opened (a long press, say). */
export const EARLY_MS = 3000;

/** Starts reading `ref` ahead of opening it (pointer down on it). */
export function readEarly(ref: DocRef): void {
  const key = docKey(ref);
  if (early?.key === key) return;
  if (early) clearTimeout(early.timer);
  const bytes = readDocument(ref);
  bytes.catch(() => {});
  early = { key, bytes, timer: setTimeout(() => (early = null), EARLY_MS) };
}

/** readDocument, using the bytes read early for this file when there are some (each read is used once). */
export function takeDocument(ref: DocRef): Promise<Uint8Array> {
  const e = early;
  if (!e || e.key !== docKey(ref)) return readDocument(ref);
  clearTimeout(e.timer);
  early = null;
  return e.bytes;
}

// The file shown in the reader. "Edit" and the tools working on it take its bytes from pdf.js, which
// holds them already, instead of reading the file again (on Android, a slow content:// read).
let shown: { key: string; data: () => Promise<Uint8Array> } | null = null;
export function setShownDocument(ref: DocRef | null, data?: () => Promise<Uint8Array>): void {
  shown = ref && data ? { key: docKey(ref), data } : null;
}
/** readDocument, served from the reader's copy when `ref` is the file it shows. */
export function readShownOr(ref: DocRef): Promise<Uint8Array> {
  const s = shown;
  return s && s.key === docKey(ref) ? s.data().catch(() => readDocument(ref)) : readDocument(ref);
}

export async function pickPdf(): Promise<DocRef | null> {
  const picked = await open({ multiple: false, directory: false, filters: [{ name: "PDF", extensions: ["pdf"] }] });
  return typeof picked === "string" ? toDocRef(picked) : null;
}

/**
 * Picks a certificate (.p12/.pfx) to sign with. Android's picker filters by MIME type, which
 * certificate files seldom carry, so there every file is offered.
 */
export async function pickCertificate(android: boolean): Promise<DocRef | null> {
  const picked = await open({ multiple: false, directory: false, filters: android ? undefined : [{ name: "Certificate", extensions: ["p12", "pfx"] }] });
  return typeof picked === "string" ? toDocRef(picked) : null;
}

/** Every extension the app can open or convert (see convert/formats.ts). */

/** Picks one or more files the app can open or convert. */
export async function pickFiles(multiple = true): Promise<DocRef[]> {
  const picked = await open({ multiple, directory: false, filters: [{ name: "Documents", extensions: OPENABLE_EXTS }] });
  const list = Array.isArray(picked) ? picked : typeof picked === "string" ? [picked] : [];
  return keepAccess(list.map(toDocRef));
}

/**
 * Android: private copies (kept so Recent can reopen a file after its grant ended) of files that are
 * no longer in Recent are deleted. Called once at start, after any Undo of a removal has had its time.
 */
export function pruneCopies(recent: DocRef[], send = (uris: string[]) => invoke("android_prune_copies", { keep: uris })): Promise<unknown> {
  return send(recent.flatMap((r) => (r.kind === "uri" ? [r.uri] : []))).catch(() => {});
}

/** Android: keep read access to picked files after a restart, so Recent can reopen them. */
export function keepAccess(refs: DocRef[]): DocRef[] {
  for (const r of refs) if (r.kind === "uri") invoke("android_persist", { uri: r.uri }).catch(() => {});
  return refs;
}

// A URI's name never changes, but one file is resolved two or three times on its way in (open, the
// not-a-PDF sheet, the convert queue) and an untyped one is read whole to sniff it: remember the answer.
const names = new Map<string, Promise<string>>();
const NAMES_MAX = 64;

/** The file's real name. Android content URIs are often opaque ("document:1000"), so ask the system. */
export function resolveName(ref: DocRef): Promise<string> {
  if (ref.kind !== "uri") return Promise.resolve(docName(ref));
  const hit = names.get(ref.uri);
  if (hit) return hit;
  const p = lookUpName(ref);
  names.set(ref.uri, p);
  p.catch(() => names.delete(ref.uri));
  if (names.size > NAMES_MAX) names.delete(names.keys().next().value!);
  return p;
}

/** Test hook: forget remembered names. */
export const forgetNames = () => names.clear();

async function lookUpName(ref: DocRef & { kind: "uri" }): Promise<string> {
  {
    const r = await invoke<{ name?: string | null; mime?: string | null }>("android_display_name", { uri: ref.uri }).catch(() => null);
    const name = nameWithType(r?.name || docName(ref), r?.mime);
    const said = fmtOf(name);
    if (said && said !== "doc") return name;
    // Neither the name nor the type says what it is (e.g. "application/octet-stream"), or it says .doc,
    // which is often a renamed .docx: look at the bytes.
    const f = await readDocument(ref).then(sniffFmt, () => null);
    if (said) return f === "docx" ? name.trim().replace(/\.doc$/i, ".docx") : name;
    return f ? `${name.trim()}.${f}` : name;
  }
}

/** The folder holding a desktop file ("" for Android content URIs: outputs go to Downloads). */
export function folderOf(ref: DocRef): string {
  if (ref.kind !== "path" || ref.path.startsWith("dev:")) return "";
  const i = Math.max(ref.path.lastIndexOf("/"), ref.path.lastIndexOf("\\"));
  if (i < 0) return "";
  const dir = ref.path.slice(0, i);
  // A root keeps its separator: "C:" alone means "the current folder on C:", and "" is no folder at all.
  return dir === "" || /^[a-z]:$/i.test(dir) ? ref.path.slice(0, i + 1) : dir;
}

// The words of output names follow the app's language ("report (مدمج).pdf" in Arabic). App sets
// them when the language changes; until then, and for a word without a translation, English stays.
let suffixWords: Record<string, string> = {};
let partWord: (n: number) => string = (n) => `part ${n}`;
export function setSuffixLanguage(words: Record<string, string>, part: (n: number) => string): void {
  suffixWords = words;
  partWord = part;
}
/** The output-name word for `suffix` in the app's language ("merged" → "مدمج", "part 2" → "جزء 2"). */
export function localSuffix(suffix: string): string {
  const part = /^part (\d+)$/.exec(suffix);
  if (part) return partWord(Number(part[1]));
  return suffixWords[suffix] ?? suffix;
}

/** "report.pdf" + "edited" → "report (edited).pdf"; editing that again stays "report (edited).pdf". */
export const suffixName = (name: string, suffix: string, ext = "pdf") => {
  let base = name.replace(/\.[^./\\]+$/, "");
  const tail = ` (${localSuffix(suffix)})`;
  while (base.endsWith(tail)) base = base.slice(0, -tail.length);
  return `${base}${tail}.${ext}`;
};
