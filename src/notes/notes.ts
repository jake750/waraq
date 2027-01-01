// Notes as data: what a note is, and everything the list does with them (sort, filter, folders,
// tags, reminders, tasks). Pure, so it is all tested without a screen.

import { foldText, matchWords } from "../text/fold";
import { eachNode, plainOf, type Rich } from "../write/engine";
import { TAG_RE } from "../write/nodes";
import { dayOf, nextTime, type Repeat } from "./time";

export * from "./time";

export const COLORS = ["plain", "amber", "rose", "green", "blue", "violet", "gray"] as const;
export type NoteColor = (typeof COLORS)[number];
export const PAPERS = ["none", "lines", "grid", "dots"] as const;
export type Paper = (typeof PAPERS)[number];
export type NoteFont = "sans" | "naskh" | "ruqaa" | "mono";
export const FONTS: NoteFont[] = ["sans", "naskh", "ruqaa", "mono"];
export type Reminder = { at: number; repeat?: Repeat };

/** How a note looks; a new note starts with the last choice. */
export type Look = { color: NoteColor; paper: Paper; font: NoteFont; size: 0 | 1 | 2; loose: boolean; /** How wide the lines run (missing: the usual width). */ width?: "narrow" | "wide" };
export const DEFAULT_LOOK: Look = { color: "plain", paper: "none", font: "sans", size: 1, loose: false };

export type NoteMeta = Look & {
  id: string;
  title: string;
  /** The first lines of its text. */
  snippet: string;
  /** Its words, for searching (the first SEARCH_MAX characters). */
  text: string;
  thumb?: string;
  created: number;
  updated: number;
  folder: string | null;
  tags: string[];
  /** To-dos: done, all. */
  tasks: [number, number];
  /** The first few to-dos, shown (and ticked) on the card. */
  todos?: { text: string; done: boolean }[];
  audio: boolean;
  /** Has an attached file. */
  files?: boolean;
  pinned?: boolean;
  archived?: boolean;
  trashed?: number;
  remind?: Reminder;
  /** An encrypted note: nothing above is real until the vault is open. */
  sealed?: boolean;
};
/** What a note's words decide about it. The rest (colour, folder, pin …) is changed by `patch` alone. */
export const WORDS = ["title", "snippet", "text", "tags", "tasks", "todos", "audio", "files", "thumb", "updated"] as const;
/** `from`'s words over everything else `here` says about the same note. */
export const withWords = (here: NoteMeta, from: NoteMeta): NoteMeta => ({ ...here, ...(Object.fromEntries(WORDS.map((k) => [k, from[k]])) as Pick<NoteMeta, (typeof WORDS)[number]>) });
/** How the list and an open note share a screen this wide: side by side or not, the list's width and its columns. */
export function panes(width: number, open: boolean, list: boolean): { beside: boolean; listWidth: number; cols: number } {
  const beside = width >= BESIDE;
  const split = beside && open;
  const listWidth = split ? Math.round(Math.max(300, Math.min(380, width * 0.34))) : width;
  return { beside, listWidth, cols: split || list ? 1 : Math.max(2, Math.min(5, Math.floor(listWidth / 230))) };
}
/** From this width the list and the note sit side by side. */
export const BESIDE = 840;
export type NoteBody = { doc: Rich; versions?: { at: number; title: string; doc: Rich }[] };

export const SEARCH_MAX = 20_000;
export const TRASH_DAYS = 30;
const DAY = 86_400_000;

export const blankMeta = (id: string, look: Look, folder: string | null, now: number): NoteMeta => ({
  ...look,
  id,
  title: "",
  snippet: "",
  text: "",
  created: now,
  updated: now,
  folder,
  tags: [],
  tasks: [0, 0],
  audio: false,
});

export const tagsOf = (text: string): string[] => [...new Set([...text.matchAll(TAG_RE)].map((m) => m[2]))];

/** What the list shows of a note, read from its text. */
export function digest(doc: Rich): Pick<NoteMeta, "snippet" | "text" | "tags" | "tasks" | "audio" | "files" | "todos"> & { image?: string } {
  const text = plainOf(doc);
  const tasks: [number, number] = [0, 0];
  let audio = false;
  let files = false;
  let image: string | undefined;
  eachNode(doc, (n) => {
    if (n.type === "taskItem") {
      tasks[1]++;
      if (n.attrs?.checked) tasks[0]++;
    } else if (n.type === "audio") audio = true;
    else if (n.type === "attachment") files = true;
    else if (n.type === "image") image ??= n.attrs?.src as string | undefined;
  });
  const todos = tasks[1] ? firstTasks(doc) : undefined;
  const lines = text.split("\n").filter((l) => l.trim() && !todos?.some((t) => t.text === l));
  return { todos, snippet: lines.slice(0, 8).join("\n").slice(0, 320), text: text.slice(0, SEARCH_MAX), tags: tagsOf(text), tasks, audio, files, image };
}

/** Nothing in it: no words, no picture, no recording (it is thrown away when left). */
export const isEmptyNote = (title: string, doc: Rich): boolean => {
  if (title.trim() || plainOf(doc)) return false;
  let some = false;
  eachNode(doc, (n) => {
    if (["image", "audio", "attachment", "equation", "table", "horizontalRule", "taskItem"].includes(n.type ?? "")) some = true;
  });
  return !some;
};

// ---- the list ----

export type SortBy = "updated" | "created" | "title" | "color";
export type Shelf = "notes" | "archive" | "trash" | "reminders";
export type Filter = { shelf: Shelf; folder: string | null | "none"; tag: string | null; query: string; has: "image" | "tasks" | "audio" | "remind" | null; color: NoteColor | null };
export const NO_FILTER: Filter = { shelf: "notes", folder: null, tag: null, query: "", has: null, color: null };

export function sortNotes(notes: NoteMeta[], by: SortBy, reverse = false): NoteMeta[] {
  const cmp: Record<SortBy, (a: NoteMeta, b: NoteMeta) => number> = {
    updated: (a, b) => b.updated - a.updated,
    created: (a, b) => b.created - a.created,
    title: (a, b) => (a.title || a.snippet).localeCompare(b.title || b.snippet, "ar", { numeric: true }) || b.updated - a.updated,
    color: (a, b) => COLORS.indexOf(a.color) - COLORS.indexOf(b.color) || b.updated - a.updated,
  };
  const sorted = [...notes].sort(cmp[by]);
  return reverse ? sorted.reverse() : sorted;
}

export function filterNotes(notes: NoteMeta[], f: Filter): NoteMeta[] {
  return notes.filter((n) => {
    if (n.sealed) return false;
    if (f.shelf === "trash" ? !n.trashed : n.trashed) return false;
    if (f.shelf === "archive" ? !n.archived : f.shelf === "notes" && n.archived && !f.query) return false;
    if (f.shelf === "reminders" && !n.remind) return false;
    if (f.folder === "none" ? n.folder : f.folder && n.folder !== f.folder) return false;
    if (f.tag && !n.tags.includes(f.tag)) return false;
    if (f.color && n.color !== f.color) return false;
    if (f.has === "image" && !n.thumb) return false;
    if (f.has === "tasks" && !n.tasks[1]) return false;
    if (f.has === "audio" && !n.audio) return false;
    if (f.has === "remind" && !n.remind) return false;
    return !f.query.trim() || matchWords(f.query, n.title, n.text);
  });
}

/** The words around the first match of `query`, or the note's own first lines. */
export function excerpt(n: NoteMeta, query: string, around = 60): string {
  const word = query.trim().split(/\s+/)[0];
  if (!word) return n.snippet;
  const line = n.text.split("\n").find((l) => foldText(l).includes(foldText(word)));
  if (!line || n.snippet.split("\n").slice(0, 2).includes(line)) return n.snippet;
  const i = Math.max(0, foldText(line).indexOf(foldText(word)) - around);
  return `${i ? "…" : ""}${line.slice(i, i + around * 4)}`;
}

/** Splits cards into columns, each next card going to the shortest one. */
export function columnsOf<T>(items: T[], count: number, height: (t: T) => number): T[][] {
  const cols = Array.from({ length: Math.max(1, count) }, () => ({ h: 0, items: [] as T[] }));
  for (const it of items) {
    const c = cols.reduce((a, b) => (b.h < a.h - 1 ? b : a));
    c.items.push(it);
    c.h += height(it);
  }
  return cols.map((c) => c.items);
}

export const expiredTrash = (notes: { id: string; trashed?: number }[], now: number): string[] => notes.filter((n) => n.trashed && now - n.trashed > TRASH_DAYS * DAY).map((n) => n.id);

export type Folder = { id: string; name: string; color: NoteColor };
export const countIn = (notes: NoteMeta[], folder: string | null) => notes.filter((n) => !n.trashed && !n.archived && !n.sealed && n.folder === folder).length;
export function moveFolder(folders: Folder[], id: string, by: 1 | -1): Folder[] {
  const i = folders.findIndex((f) => f.id === id);
  const j = i + by;
  if (i < 0 || j < 0 || j >= folders.length) return folders;
  const out = [...folders];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

/** Tags in use, the most used first. */
export function allTags(notes: NoteMeta[]): [string, number][] {
  const by = new Map<string, number>();
  for (const n of notes) if (!n.trashed && !n.archived && !n.sealed) for (const t of n.tags) by.set(t, (by.get(t) ?? 0) + 1);
  return [...by].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ar"));
}

// ---- tasks ----

export type Task = { id: string; text: string; done?: number; due?: string; high?: boolean; repeat?: Repeat };
export const isLate = (t: Task, now: number) => !t.done && !!t.due && t.due < dayOf(now);

/** Ticks or unticks a task; a repeating one, once done, comes back with its next date. */
export function toggleTask(tasks: Task[], id: string, now: number, newId: string): Task[] {
  return tasks.flatMap((t) => {
    if (t.id !== id) return [t];
    if (t.done) return [{ ...t, done: undefined }];
    const done: Task = { ...t, done: now, repeat: undefined };
    if (!t.repeat) return [done];
    const from = new Date(`${t.due ?? dayOf(now)}T12:00`).getTime();
    const end = new Date(`${dayOf(now)}T23:59`).getTime();
    return [{ ...t, id: newId, due: dayOf(nextTime(from, t.repeat, end)) }, done];
  });
}
export function moveTask(tasks: Task[], id: string, before: string | null): Task[] {
  const t = tasks.find((x) => x.id === id);
  if (!t || id === before) return tasks;
  const rest = tasks.filter((x) => x.id !== id);
  const i = before ? rest.findIndex((x) => x.id === before) : rest.length;
  return [...rest.slice(0, i < 0 ? rest.length : i), t, ...rest.slice(i < 0 ? rest.length : i)];
}

// ---- to-dos inside a note ----

type Change = (items: Rich[]) => Rich[];
function mapLists(doc: Rich, f: Change): Rich {
  const content = doc.content?.map((c) => mapLists(c, f));
  if (doc.type === "taskList" && content) return { ...doc, content: f(content) };
  return content ? { ...doc, content } : doc;
}
/** A list with nothing left in it is not allowed: it goes, and a note always keeps one paragraph. */
function prune(doc: Rich): Rich {
  const content = doc.content?.map(prune).filter((c) => c.type !== "taskList" || c.content?.length);
  if (doc.type === "doc" && !content?.length) return { ...doc, content: [{ type: "paragraph" }] };
  return content ? { ...doc, content } : doc;
}
const checked = (n: Rich) => !!n.attrs?.checked;
export const doneLast = (doc: Rich) => mapLists(doc, (l) => [...l.filter((n) => !checked(n)), ...l.filter(checked)]);
export const dropDone = (doc: Rich) => prune(mapLists(doc, (l) => l.filter((n) => !checked(n))));
export const uncheckAll = (doc: Rich) => mapLists(doc, (l) => l.map((n) => ({ ...n, attrs: { ...n.attrs, checked: false } })));
/** Ticks the `index`th to-do of a note (from its card). */
export function tickTask(doc: Rich, index: number): Rich {
  let i = -1;
  const walk = (n: Rich): Rich => {
    const hit = n.type === "taskItem" && ++i === index;
    const content = n.content?.map(walk);
    return { ...n, ...(hit ? { attrs: { ...n.attrs, checked: !checked(n) } } : {}), ...(content ? { content } : {}) };
  };
  return walk(doc);
}
/** The first few to-dos, for the card. */
export function firstTasks(doc: Rich, max = 4): { text: string; done: boolean }[] {
  const out: { text: string; done: boolean }[] = [];
  eachNode(doc, (n) => {
    if (n.type === "taskItem" && out.length < max) out.push({ text: plainOf({ type: "doc", content: n.content?.filter((c) => c.type === "paragraph") }), done: checked(n) });
  });
  return out;
}
