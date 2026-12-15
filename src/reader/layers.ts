// Layers (optional content): one visibility setting per open document, shared by every page's
// drawing, so hiding a layer in the Info panel hides it on all pages.
import type { PDFDocumentProxy } from "pdfjs-dist";

type Config = Awaited<ReturnType<PDFDocumentProxy["getOptionalContentConfig"]>>;
const configs = new WeakMap<PDFDocumentProxy, Promise<Config>>();

/** The document's layer setting, made once. */
export function layerConfig(doc: PDFDocumentProxy): Promise<Config> {
  let c = configs.get(doc);
  if (!c) configs.set(doc, (c = doc.getOptionalContentConfig()));
  return c;
}

export type Layer = { id: string; name: string; visible: boolean };

/** The document's layers, in the file's order (none for most documents). */
export async function listLayers(doc: PDFDocumentProxy): Promise<Layer[]> {
  const c = await layerConfig(doc);
  return [...c].map(([id, g]: [string, { name?: string; visible: boolean }]) => ({ id, name: g.name || id, visible: g.visible }));
}

export async function setLayer(doc: PDFDocumentProxy, id: string, visible: boolean) {
  (await layerConfig(doc)).setVisibility(id, visible);
}
