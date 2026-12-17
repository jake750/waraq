import { MAX_PIECE, langOf, pieceLang, pieces } from "../../src/reader/speech";

test("text is spoken a sentence at a time, Arabic and English stops alike", () => {
  expect(pieces("الكتاب صديق. لا يمل؟ Yes!  It works.")).toEqual(["الكتاب صديق.", "لا يمل؟", "Yes!", "It works."]);
  expect(pieces("   ")).toEqual([]);
});

test("a long sentence is cut at commas or spaces, never longer than the limit", () => {
  const long = Array.from({ length: 80 }, (_, i) => `كلمة${i}،`).join(" ");
  const ps = pieces(long);
  expect(ps.length).toBeGreaterThan(1);
  expect(ps.every((p) => p.length <= MAX_PIECE)).toBe(true);
  expect(ps.join(" ").replace(/\s+/g, " ")).toBe(long);
});

test("the voice follows the letters", () => {
  expect(langOf("الفصل الأول من الكتاب book")).toBe("ar");
  expect(langOf("Chapter one, الفصل")).toBe("en");
});

import { narrator, type Voice } from "../../src/reader/speech";

function fakeVoice(said: string[], langs = ["ar", "en"]) {
  let pending: { ok(): void; no(e: Error): void } | null = null;
  const v: Voice & { finish(): Promise<void> } = {
    has: async (l) => langs.includes(l),
    speak: (text) =>
      new Promise<void>((ok, no) => {
        said.push(text);
        pending = { ok, no };
      }),
    stop() {
      pending?.no(new Error("cancelled"));
      pending = null;
    },
    // Says the current piece, then lets the narrator move on.
    async finish() {
      const p = pending;
      pending = null;
      p?.ok();
      for (let i = 0; i < 10; i++) await Promise.resolve();
    },
  };
  return v;
}
const tick = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

test("reads on from page to page, and a pause resumes the same sentence", async () => {
  const said: string[] = [];
  const voice = fakeVoice(said);
  const pages = ["أولى. ثانية.", "ثالثة."];
  const seen: number[] = [];
  const statuses: string[] = [];
  const n = narrator({ pageCount: 2, text: async (p) => pages[p - 1], voice, onPage: (p) => seen.push(p), onStatus: (s) => statuses.push(s), onError: () => {} });
  n.start(1);
  await tick();
  expect(said).toEqual(["أولى."]);
  await voice.finish();
  expect(said).toEqual(["أولى.", "ثانية."]);
  n.pause();
  await tick();
  expect(n.status).toBe("paused");
  n.resume();
  await tick();
  expect(said).toEqual(["أولى.", "ثانية.", "ثانية."]);
  await voice.finish();
  expect(said.at(-1)).toBe("ثالثة.");
  expect(seen).toContain(2);
  await voice.finish();
  expect(n.status).toBe("idle");
});

test("no voice for the document's language: it says so and stops", async () => {
  const errors: string[] = [];
  const n = narrator({ pageCount: 1, text: async () => "نص عربي.", voice: fakeVoice([], ["en"]), onPage: () => {}, onStatus: () => {}, onError: (e) => errors.push(e) });
  n.start(1);
  await tick();
  expect(errors).toEqual(["no-voice"]);
  expect(n.status).toBe("idle");
});

test("say reads only the selected text, then stops instead of going on to the next page", async () => {
  const said: string[] = [];
  const voice = fakeVoice(said);
  const n = narrator({ pageCount: 3, text: async () => "صفحة كاملة.", voice, onPage: () => {}, onStatus: () => {}, onError: () => {} });
  n.say(2, "المقطع المحدد. وجملة ثانية.");
  await tick();
  expect(said).toEqual(["المقطع المحدد."]);
  await voice.finish();
  await voice.finish();
  expect(said).toEqual(["المقطع المحدد.", "وجملة ثانية."]);
  expect(n.status).toBe("idle");
  // Reading the pages afterwards reads the pages again, not the old selection.
  n.start(1);
  await tick();
  expect(said.at(-1)).toBe("صفحة كاملة.");
  n.stop();
});

test("numbers and addresses with dots are not cut in the middle", () => {
  expect(pieces("The rate rose 3.5 percent. See waraq.app now.")).toEqual(["The rate rose 3.5 percent.", "See waraq.app now."]);
  expect(pieces("قال: «انتهى.» ثم مضى.")).toEqual(["قال: «انتهى.»", "ثم مضى."]);
});

test("each piece is read in its own language, when the device has a voice for it", async () => {
  const both = async () => true;
  const arOnly = async (l: "ar" | "en") => l === "ar";
  expect(await pieceLang("As Ibn Khaldun wrote, history is a science.", "ar", both)).toBe("en");
  expect(await pieceLang("As Ibn Khaldun wrote, history is a science.", "ar", arOnly)).toBe("ar");
  expect(await pieceLang("قال ابن خلدون", "en", both)).toBe("ar");
  // No letters (a number): the page's language.
  expect(langOf("3.5 – 4", "en")).toBe("en");
  expect(await pieceLang("1990", "ar", both)).toBe("ar");
});
