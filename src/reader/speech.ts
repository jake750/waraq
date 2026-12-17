// Read aloud: the page's text, in reading order, spoken a sentence or so at a time by the
// system's voices: the webview's speechSynthesis on desktop, Android's TextToSpeech through the
// Kotlin plugin (Android's WebView has no speech). Pausing stops the current piece and starts it
// again on resume, the same everywhere (speechSynthesis.pause() is unreliable in Chromium).

import { invoke } from "@tauri-apps/api/core";
import { isAndroid } from "../platform";
import { loadSpeechRate } from "../prefs";

/** Longest piece spoken at once: long utterances get cut off by some engines. */
export const MAX_PIECE = 220;

/**
 * `text` cut into pieces at sentence ends (then commas, then spaces), each at most `max` long. A
 * sentence ends at a stop followed by a space (a closing quote may come between), so "3.5" and
 * "www.site.com" are read whole instead of with a pause in the middle.
 */
export function pieces(text: string, max = MAX_PIECE): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const sentences = clean.split(/(?<=[.!?؟۔…]["'»”’)\]]*)\s+/);
  const out: string[] = [];
  const push = (s: string) => {
    const v = s.trim();
    if (v) out.push(v);
  };
  for (const s of sentences) {
    if (s.length <= max) {
      push(s);
      continue;
    }
    // A long sentence: cut at commas, then at spaces.
    let cur = "";
    for (const part of s.split(/(?<=[,،؛;:])\s+|\s+/)) {
      if (cur && cur.length + part.length + 1 > max) {
        push(cur);
        cur = "";
      }
      cur = cur ? `${cur} ${part}` : part;
      while (cur.length > max) {
        push(cur.slice(0, max));
        cur = cur.slice(max);
      }
    }
    push(cur);
  }
  return out;
}

/** "ar" when most letters are Arabic, otherwise "en"; `fallback` when there are no letters at all ("3.5 – 4"). */
export function langOf(text: string, fallback: "ar" | "en" = "ar"): "ar" | "en" {
  const ar = (text.match(/[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/g) ?? []).length;
  const lat = (text.match(/[A-Za-z]/g) ?? []).length;
  if (!ar && !lat) return fallback;
  return ar >= lat ? "ar" : "en";
}

/**
 * The language to speak one piece in: its own, so an English quote in an Arabic book is read by an
 * English voice, unless the device has no voice for it (then the page's).
 */
export async function pieceLang(piece: string, page: "ar" | "en", has: (lang: "ar" | "en") => Promise<boolean>): Promise<"ar" | "en"> {
  const own = langOf(piece, page);
  return own === page || (await has(own)) ? own : page;
}

export type Voice = {
  /** Speaks `text`; resolves when it has been said, rejects with "cancelled" when stopped. */
  speak(text: string, lang: "ar" | "en"): Promise<void>;
  stop(): void;
  /** Whether this device can speak `lang` at all. */
  has(lang: "ar" | "en"): Promise<boolean>;
};

function webVoice(): Voice {
  const synth = window.speechSynthesis;
  let cancel: (() => void) | null = null;
  const voices = () =>
    new Promise<SpeechSynthesisVoice[]>((res) => {
      const v = synth.getVoices();
      if (v.length) return res(v);
      // Some engines list their voices a moment after start.
      const done = () => res(synth.getVoices());
      synth.addEventListener("voiceschanged", done, { once: true });
      setTimeout(done, 1500);
    });
  const pick = async (lang: string) => {
    const all = await voices();
    const mine = all.filter((v) => v.lang.toLowerCase().startsWith(lang));
    return mine.find((v) => v.localService) ?? mine[0] ?? null;
  };
  return {
    async has(lang) {
      return !!synth && !!(await pick(lang));
    },
    async speak(text, lang) {
      const voice = await pick(lang);
      return new Promise<void>((res, rej) => {
        const u = new SpeechSynthesisUtterance(text);
        u.lang = voice?.lang ?? (lang === "ar" ? "ar-SA" : "en-US");
        u.rate = loadSpeechRate();
        try {
          if (voice) u.voice = voice;
        } catch {
          /* not a voice this engine takes: its own pick for the language */
        }
        cancel = () => rej(new Error("cancelled"));
        u.onend = () => res();
        u.onerror = (e) => rej(new Error(e.error === "interrupted" || e.error === "canceled" ? "cancelled" : "engine-failed"));
        synth.speak(u);
      });
    },
    stop() {
      cancel?.();
      cancel = null;
      synth.cancel();
    },
  };
}

function androidVoice(): Voice {
  return {
    async has(lang) {
      return invoke<boolean>("android_tts_has", { lang }).catch(() => false);
    },
    async speak(text, lang) {
      await invoke("android_tts_speak", { text, lang, rate: loadSpeechRate() });
    },
    stop() {
      invoke("android_tts_stop").catch(() => {});
    },
  };
}

let voice: Voice | null = null;
/** The device's voice (made once). */
export const deviceVoice = (): Voice => (voice ??= isAndroid() ? androidVoice() : webVoice());
/** Whether reading aloud can work here at all. */
export const canSpeak = () => isAndroid() || (typeof window !== "undefined" && "speechSynthesis" in window);

export type NarratorStatus = "idle" | "loading" | "playing" | "paused";
export type NarratorDeps = {
  pageCount: number;
  /** The text of page `page` (1-based), in reading order. */
  text(page: number): Promise<string>;
  voice: Voice;
  /** Reading has moved on to `page`. */
  onPage(page: number): void;
  onStatus(s: NarratorStatus): void;
  /** "no-voice" (the device can't speak the document's language) or "engine-failed". */
  onError(code: "no-voice" | "engine-failed"): void;
};

/** Reads pages aloud one piece at a time, from a page to the end; pausing keeps the place. */
export function narrator(d: NarratorDeps) {
  let run = 0;
  let at = { page: 1, piece: 0 };
  /** Reading only this text (a selection) on its page, not the pages from there to the end. */
  let only: { page: number; text: string } | null = null;
  let status: NarratorStatus = "idle";
  const set = (s: NarratorStatus) => d.onStatus((status = s));

  async function play(token: number) {
    set("loading");
    const last = only ? at.page : d.pageCount;
    for (let page = at.page; page <= last; page++) {
      const ps = pieces(only ? only.text : await d.text(page).catch(() => ""));
      if (token !== run) return;
      if (page !== at.page) at = { page, piece: 0 };
      d.onPage(page);
      if (!ps.length) continue;
      const lang = langOf(ps.join(" "));
      if (!(await d.voice.has(lang))) {
        if (token !== run) return;
        set("idle");
        return d.onError("no-voice");
      }
      for (let i = at.piece; i < ps.length; i++) {
        if (token !== run) return;
        at = { page, piece: i };
        const said = await pieceLang(ps[i], lang, (l) => d.voice.has(l));
        if (token !== run) return;
        if (status !== "playing") set("playing");
        try {
          await d.voice.speak(ps[i], said);
        } catch (e) {
          if (token !== run || (e as Error).message === "cancelled") return;
          set("idle");
          return d.onError("engine-failed");
        }
      }
    }
    if (token === run) {
      at = { page: 1, piece: 0 };
      only = null;
      set("idle");
    }
  }

  return {
    /** Starts reading at the top of `page`. */
    start(page: number) {
      d.voice.stop();
      only = null;
      at = { page, piece: 0 };
      void play(++run);
    },
    /** Reads only `text` (on `page`), then stops. */
    say(page: number, text: string) {
      d.voice.stop();
      only = { page, text };
      at = { page, piece: 0 };
      void play(++run);
    },
    pause() {
      if (status === "idle") return;
      run++;
      d.voice.stop();
      set("paused");
    },
    resume() {
      if (status !== "paused") return;
      void play(++run);
    },
    stop() {
      run++;
      d.voice.stop();
      only = null;
      set("idle");
    },
    get status() {
      return status;
    },
  };
}
