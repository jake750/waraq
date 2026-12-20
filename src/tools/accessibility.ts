// Accessibility check: what keeps a screen reader (TalkBack, Narrator, VoiceOver) from reading a PDF
// well, after the PDF/UA basics. Some of it can be fixed in a copy (title, language, field
// descriptions); the rest needs the file's author (tags, picture descriptions, scanned pages → OCR).
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRef, PDFString, PDFHexString, type PDFObject } from "pdf-lib";

export type A11yCheck = "title" | "showTitle" | "lang" | "tags" | "figureAlt" | "text" | "bookmarks" | "tabOrder" | "fieldTips" | "fonts" | "access";

/** From this many pages on, a file needs bookmarks to be found one's way in (as Acrobat's check asks). */
export const BOOKMARKS_FROM = 21;

/** Pages with annotations (links, fields, comments) whose Tab key order isn't the document's structure. */
function pagesWithoutTabOrder(doc: PDFDocument): number[] {
  const out: number[] = [];
  doc.getPages().forEach((p, i) => {
    const annots = p.node.lookup(PDFName.of("Annots"));
    if (annots instanceof PDFArray && annots.size() > 0 && p.node.lookup(PDFName.of("Tabs"))?.toString() !== "/S") out.push(i);
  });
  return out;
}
export type A11yResult = { id: A11yCheck; ok: boolean; count?: number; fixable: boolean };

/** What the caller read through pdf.js: pages with no text (scans) out of those looked at. */
export type TextFacts = { pages: number; textless: number };

const str = (o: PDFObject | undefined) => (o instanceof PDFString || o instanceof PDFHexString ? o.decodeText() : "");

/** Pictures in the tag tree with neither alt text nor actual text. */
function figuresWithoutAlt(doc: PDFDocument, root: PDFDict): { figures: number; missing: number } {
  let figures = 0;
  let missing = 0;
  const seen = new Set<PDFObject>();
  const walk = (o: PDFObject | undefined, depth: number) => {
    if (!o || depth > 200) return;
    const v = o instanceof PDFRef ? doc.context.lookup(o) : o;
    if (!v || seen.has(v)) return;
    seen.add(v);
    if (v instanceof PDFArray) return v.asArray().forEach((k) => walk(k, depth + 1));
    if (!(v instanceof PDFDict)) return;
    if (v.lookupMaybe(PDFName.of("S"), PDFName)?.decodeText() === "Figure") {
      figures++;
      if (!str(v.lookup(PDFName.of("Alt"))).trim() && !str(v.lookup(PDFName.of("ActualText"))).trim()) missing++;
    }
    walk(v.get(PDFName.of("K")), depth + 1);
  };
  walk(root.get(PDFName.of("K")), 0);
  return { figures, missing };
}

/** Fonts whose shapes aren't in the file (the reader guesses them, and may guess wrong letters). */
function fontsNotEmbedded(doc: PDFDocument): number {
  const names = new Set<string>();
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFDict) || obj.lookupMaybe(PDFName.of("Type"), PDFName)?.decodeText() !== "Font") continue;
    const sub = obj.lookupMaybe(PDFName.of("Subtype"), PDFName)?.decodeText();
    if (sub === "Type3" || sub === "Type0") continue; // Type3 draws its own shapes; Type0 is judged by its descendant
    const fd = obj.lookupMaybe(PDFName.of("FontDescriptor"), PDFDict);
    const embedded = !!fd && ["FontFile", "FontFile2", "FontFile3"].some((k) => fd.has(PDFName.of(k)));
    if (!embedded) names.add(obj.lookupMaybe(PDFName.of("BaseFont"), PDFName)?.decodeText() ?? String(names.size));
  }
  return names.size;
}

/** Every check, in the order the report shows them. */
export async function checkAccessibility(bytes: Uint8Array, text: TextFacts): Promise<A11yResult[]> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  const cat = doc.catalog;
  const prefs = cat.lookupMaybe(PDFName.of("ViewerPreferences"), PDFDict);
  const mark = cat.lookupMaybe(PDFName.of("MarkInfo"), PDFDict);
  const root = cat.lookupMaybe(PDFName.of("StructTreeRoot"), PDFDict);
  const tagged = !!root && mark?.get(PDFName.of("Marked"))?.toString() === "true";
  const figs = root ? figuresWithoutAlt(doc, root) : { figures: 0, missing: 0 };
  const fields = doc.getForm().getFields();
  const untipped = fields.filter((f) => !str(f.acroField.dict.lookup(PDFName.of("TU"))).trim()).length;
  const fonts = fontsNotEmbedded(doc);
  const pages = doc.getPageCount();
  const outline = cat.lookupMaybe(PDFName.of("Outlines"), PDFDict);
  const tabs = pagesWithoutTabOrder(doc);
  // An encrypted file must still let assistive technology read it (permission bit 10).
  const enc = doc.context.trailerInfo.Encrypt;
  const encDict = enc ? doc.context.lookup(enc) : undefined;
  const p = encDict instanceof PDFDict ? Number(encDict.get(PDFName.of("P"))?.toString() ?? -1) : -1;
  return [
    { id: "title", ok: !!doc.getTitle()?.trim(), fixable: true },
    { id: "showTitle", ok: prefs?.get(PDFName.of("DisplayDocTitle"))?.toString() === "true", fixable: true },
    { id: "lang", ok: !!str(cat.lookup(PDFName.of("Lang"))).trim(), fixable: true },
    { id: "tags", ok: tagged, fixable: false },
    { id: "figureAlt", ok: figs.missing === 0, count: figs.missing, fixable: false },
    { id: "text", ok: text.textless === 0, count: text.textless, fixable: false },
    { id: "bookmarks", ok: pages < BOOKMARKS_FROM || !!outline?.has(PDFName.of("First")), count: pages, fixable: false },
    { id: "tabOrder", ok: tabs.length === 0, count: tabs.length, fixable: tabs.length > 0 },
    { id: "fieldTips", ok: untipped === 0, count: untipped, fixable: untipped > 0 },
    { id: "fonts", ok: fonts === 0, count: fonts, fixable: false },
    { id: "access", ok: !(encDict instanceof PDFDict) || (p & 512) !== 0, fixable: false },
  ];
}

/** A field's name as words: "first_name" → "first name", "form1[0].Phone" → "Phone". */
export function fieldWords(name: string): string {
  const last = name.split(".").pop() ?? name;
  return last
    .replace(/\[\d+\]/g, "")
    .replace(/[_-]+/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .trim();
}

/** A copy with what can be fixed fixed: the title (shown in the window), the language, field descriptions, Tab order. */
export async function fixAccessibility(bytes: Uint8Array, o: { title: string; lang: string }): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  doc.setTitle(doc.getTitle()?.trim() || o.title, { showInWindowTitleBar: true });
  if (!str(doc.catalog.lookup(PDFName.of("Lang"))).trim()) doc.setLanguage(o.lang);
  for (const f of doc.getForm().getFields()) {
    const d = f.acroField.dict;
    const words = fieldWords(f.getName());
    if (!str(d.lookup(PDFName.of("TU"))).trim() && words) d.set(PDFName.of("TU"), PDFHexString.fromText(words));
  }
  // Tab follows the document's structure (reading order) on pages with links, fields or comments.
  for (const i of pagesWithoutTabOrder(doc)) doc.getPage(i).node.set(PDFName.of("Tabs"), PDFName.of("S"));
  return doc.save({ useObjectStreams: false });
}
