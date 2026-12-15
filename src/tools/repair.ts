// Repair: a damaged PDF saved again as a sound one. Junk before the header is dropped, the file
// is read object by object (so a broken or missing cross-reference table doesn't matter, and a
// cut-off file keeps the objects it still has), a broken page tree is rebuilt from the pages
// found in the file, and the result is written with a fresh cross-reference table.
// When even that can't read it, `rebuild` (pdf.js, which forgives more) remakes it from pictures.

import { PDFDict, PDFDocument, PDFName, PDFRef, EncryptedPDFError } from "pdf-lib";
import { ConvertError } from "../convert/errors";

export type RepairResult = { bytes: Uint8Array; how: "rewritten" | "tree" | "pictures"; pages: number };
/** The file remade from page pictures by a more forgiving reader, or null when it can't read it either. */
export type Rebuild = (bytes: Uint8Array) => Promise<{ bytes: Uint8Array; pages: number } | null>;

/** The file from its `%PDF-` header on (some tools put junk before it). */
export function fromHeader(bytes: Uint8Array): Uint8Array {
  const limit = Math.min(bytes.length - 5, 64 * 1024);
  for (let i = 0; i <= limit; i++)
    if (bytes[i] === 0x25 && bytes[i + 1] === 0x50 && bytes[i + 2] === 0x44 && bytes[i + 3] === 0x46 && bytes[i + 4] === 0x2d) return i ? bytes.subarray(i) : bytes;
  return bytes;
}

/** The file up to the end of its last whole object, or null when there is none to cut at. */
export function toLastObject(bytes: Uint8Array): Uint8Array | null {
  const end = [0x65, 0x6e, 0x64, 0x6f, 0x62, 0x6a]; // "endobj"
  for (let i = bytes.length - end.length; i > 0; i--) {
    if (end.every((c, k) => bytes[i + k] === c)) {
      const cut = i + end.length;
      return cut < bytes.length ? bytes.subarray(0, cut) : null;
    }
  }
  return null;
}

/**
 * The pages the page tree leads to, or null when the tree is broken: it can't be walked, leads to
 * no page, or leaves out pages that still name one of its nodes as their parent.
 */
function treePages(pdf: PDFDocument): number | null {
  try {
    const pages = pdf.getPages();
    if (!pages.length) return null;
    const inTree = new Set(pages.map((p) => p.ref.toString()));
    const nodes = new Set<string>();
    for (const p of pages) {
      let parent = p.node.get(PDFName.of("Parent"));
      for (let depth = 0; parent instanceof PDFRef && depth < 64 && !nodes.has(parent.toString()); depth++) {
        nodes.add(parent.toString());
        parent = (pdf.context.lookup(parent) as PDFDict | undefined)?.get(PDFName.of("Parent"));
      }
    }
    for (const [ref, obj] of pdf.context.enumerateIndirectObjects()) {
      if (!(obj instanceof PDFDict) || String(obj.get(PDFName.of("Type"))) !== "/Page" || inTree.has(ref.toString())) continue;
      const parent = obj.get(PDFName.of("Parent"));
      if (parent instanceof PDFRef && nodes.has(parent.toString())) return null;
    }
    return pages.length;
  } catch {
    return null;
  }
}

/** A new page tree holding every page object in the file, in the order they appear. */
function rebuildTree(pdf: PDFDocument): number {
  const ctx = pdf.context;
  const pages: PDFRef[] = [];
  for (const [ref, obj] of ctx.enumerateIndirectObjects())
    if (obj instanceof PDFDict && String(obj.get(PDFName.of("Type"))) === "/Page") pages.push(ref);
  if (!pages.length) return 0;
  const tree = ctx.obj({ Type: "Pages", Kids: pages, Count: pages.length }) as PDFDict;
  const treeRef = ctx.register(tree);
  for (const ref of pages) {
    const page = ctx.lookup(ref) as PDFDict;
    // Things a page may have inherited from its old parents.
    const parent = page.lookup(PDFName.of("Parent"));
    for (const key of ["Resources", "MediaBox", "CropBox", "Rotate"])
      if (!page.get(PDFName.of(key)) && parent instanceof PDFDict) {
        const v = parent.get(PDFName.of(key));
        if (v) page.set(PDFName.of(key), v);
      }
    if (!page.get(PDFName.of("MediaBox"))) page.set(PDFName.of("MediaBox"), ctx.obj([0, 0, 595.28, 841.89]));
    if (!page.get(PDFName.of("Resources"))) page.set(PDFName.of("Resources"), ctx.obj({}));
    page.set(PDFName.of("Parent"), treeRef);
  }
  let catalog = ctx.trailerInfo.Root ? ctx.lookup(ctx.trailerInfo.Root) : undefined;
  if (!(catalog instanceof PDFDict)) {
    catalog = ctx.obj({ Type: "Catalog" }) as PDFDict;
    ctx.trailerInfo.Root = ctx.register(catalog);
  }
  (catalog as PDFDict).set(PDFName.of("Pages"), treeRef);
  // An outline or form pointing into the old tree may be broken too: drop what no longer reads.
  for (const key of ["Outlines", "PageLabels", "OpenAction"]) {
    try {
      (catalog as PDFDict).lookup(PDFName.of(key));
    } catch {
      (catalog as PDFDict).delete(PDFName.of(key));
    }
  }
  return pages.length;
}

export async function repairPdf(input: Uint8Array, rebuild?: Rebuild): Promise<RepairResult> {
  const bytes = fromHeader(input);
  let pdf: PDFDocument | null = null;
  // As it is, then (for a file cut off inside an object) up to its last whole object.
  for (const candidate of [bytes, toLastObject(bytes)]) {
    if (!candidate) continue;
    try {
      pdf = await PDFDocument.load(candidate, { updateMetadata: false, throwOnInvalidObject: false });
      break;
    } catch (e) {
      if (e instanceof EncryptedPDFError || /encrypted/i.test(String(e))) throw new ConvertError("protected");
    }
  }
  if (pdf) {
    let pages = treePages(pdf);
    let how: RepairResult["how"] = "rewritten";
    if (!pages) {
      pages = rebuildTree(pdf);
      how = "tree";
    }
    if (pages) {
      try {
        // (pdf-lib caches its page list from before a rebuild, so it must not add a "missing" page)
        const out = await pdf.save({ useObjectStreams: true, addDefaultPage: false });
        // Check the result reads back with its pages.
        const back = await PDFDocument.load(out, { updateMetadata: false });
        if (back.getPageCount() === pages) return { bytes: out, how, pages };
      } catch {
        /* falls through to the pictures */
      }
    }
  }
  const remade = rebuild ? await rebuild(bytes).catch(() => null) : null;
  if (remade && remade.pages) return { bytes: remade.bytes, how: "pictures", pages: remade.pages };
  throw new ConvertError("bad-input", "unrepairable");
}
