// The sources of a document, and how each style writes them in the text and in the list at its end.

export type Source = { id: string; kind: "book" | "article" | "web"; author: string; title: string; year: string; in: string; url: string };
export type CiteStyle = "apa" | "mla" | "chicago";
export const CITE_STYLES: { id: CiteStyle; name: string }[] = [
  { id: "apa", name: "APA" },
  { id: "mla", name: "MLA" },
  { id: "chicago", name: "Chicago" },
];
const isAr = (s: string) => /[\u0600-\u06ff]/.test(s);
const nd = (s: Source) => s.year.trim() || (isAr(s.title + s.author) ? "د.ت" : "n.d.");
const short = (s: Source) => {
  const first = s.author.split(/[;؛]|\s+(?:and|&)\s+/)[0].trim();
  // "Khatib, Sara" and "Sara Khatib": the family name.
  return (first.includes(",") ? first.split(",")[0] : isAr(first) ? first : (first.split(/\s+/).at(-1) ?? "")) || s.title;
};

/** What goes in the line: (Khatib, 2024). */
export function inText(s: Source, style: CiteStyle): string {
  const comma = isAr(s.title + s.author) ? "، " : ", ";
  return style === "mla" ? `(${short(s)})` : style === "chicago" ? `(${short(s)} ${nd(s)})` : `(${short(s)}${comma}${nd(s)})`;
}

/** A source's line in the list, as pieces: titles that stand alone are in italics. */
export function entry(s: Source, style: CiteStyle): { text: string; italic?: boolean }[] {
  const ar = isAr(s.title + s.author);
  const [comma, dot] = [ar ? "، " : ", ", ". "];
  const who = s.author.trim().replace(/\.$/, "");
  const where = s.in.trim().replace(/\.$/, "");
  const part = s.kind === "article";
  const [open, close] = ar ? ["«", "»"] : ["“", "”"];
  const title = part && style !== "apa" ? [{ text: `${open}${s.title}${ar ? "" : "."}${close}${ar ? dot : " "}` }] : [{ text: s.title, italic: !part }, { text: dot }];
  const out: { text: string; italic?: boolean }[] = [];
  const url = s.url.trim() ? [{ text: s.url.trim() }] : [];
  if (style === "apa") out.push({ text: who ? `${who} (${nd(s)})${dot}` : "" }, ...title, ...(who ? [] : [{ text: `(${nd(s)})${dot}` }]), ...(where ? [{ text: where, italic: part }, { text: dot }] : []), ...url);
  else if (style === "mla") out.push({ text: who ? who + dot : "" }, ...title, ...(where ? [{ text: where, italic: part }, { text: comma }] : []), { text: nd(s) + dot }, ...url);
  else out.push({ text: who ? `${who}${dot}${nd(s)}${dot}` : "" }, ...title, ...(who ? [] : [{ text: nd(s) + dot }]), ...(where ? [{ text: where, italic: part }, { text: dot }] : []), ...url);
  return out.filter((p) => p.text).map((p, i, a) => (i === a.length - 1 ? { ...p, text: p.text.trimEnd() } : p));
}
export const sortSources = (list: Source[]) => [...list].sort((a, b) => Number(isAr(b.author || b.title)) - Number(isAr(a.author || a.title)) || (a.author || a.title).localeCompare(b.author || b.title, isAr(a.author || a.title) ? "ar" : "en"));
export function cleanSources(v: unknown): Source[] {
  const s = (x: unknown) => (typeof x === "string" ? x.slice(0, 1000) : "");
  return Array.isArray(v) ? v.filter((x) => x && typeof x.id === "string").map((x) => ({ id: x.id, kind: ["book", "article", "web"].includes(x.kind) ? x.kind : "book", author: s(x.author), title: s(x.title), year: s(x.year), in: s(x.in), url: s(x.url) })) : [];
}
