// Reminders. On Android the system wakes a notification even with the app closed (Reminders.kt); on
// the desktop App shows them while Waraq is open. What is due is mirrored in localStorage, so App can
// look without loading the notes.

import { invoke } from "@tauri-apps/api/core";
import { isAndroid } from "../platform";
import type { NoteMeta } from "./notes";
import { nextTime } from "./time";

export type Due = { id: string; title: string; at: number; repeat?: "day" | "week" | "month" };
const KEY = "waraq.reminders";

export const dueOf = (notes: Pick<NoteMeta, "id" | "title" | "snippet" | "remind" | "trashed" | "sealed">[]): Due[] =>
  notes.flatMap((n) => (n.remind && !n.trashed && !n.sealed ? [{ id: n.id, title: n.title.trim() || n.snippet.split("\n")[0].slice(0, 80), at: n.remind.at, repeat: n.remind.repeat }] : []));

export function loadDue(): Due[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((d): d is Due => !!d && typeof d.id === "string" && typeof d.at === "number") : [];
  } catch {
    return [];
  }
}

/** Passes the reminders on when they changed (a note saved every second mustn't re-set every alarm). */
export function syncReminders(notes: NoteMeta[]): void {
  const due = dueOf(notes);
  const text = JSON.stringify(due);
  try {
    if ((localStorage.getItem(KEY) ?? "[]") === text) return;
    localStorage.setItem(KEY, text);
  } catch {
    return; // no storage (tests)
  }
  if (isAndroid()) invoke("android_reminders", { due }).catch(() => {});
}

/** Asks for the notification permission where it is needed (Android 13+). False: refused. */
export const askNotify = (): Promise<boolean> => (isAndroid() ? invoke<boolean>("android_ask_notify").catch(() => false) : Promise.resolve(true));

/** When it is due next, after `from`: the time itself, or a repeating one's next turn (null: it is over). */
export const nextDue = (d: Pick<Due, "at" | "repeat">, from: number): number | null => (d.at > from ? d.at : d.repeat ? nextTime(d.at, d.repeat, from) : null);

/** Those that came due between two looks at the clock. */
export const dueBetween = (due: Due[], from: number, to: number) =>
  due.filter((d) => {
    const at = nextDue(d, from);
    return at !== null && at <= to;
  });
