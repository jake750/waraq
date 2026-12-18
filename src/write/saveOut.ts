// Exports on the real platform: the print engine, the bundled fonts, pictures of pages, saving.
import { invoke } from "@tauri-apps/api/core";
import { saveOutput, printPdf, officeStatus, officeConvert, writeNew, NO_OFFICE } from "../convert/native";
import type { Saved } from "../convert/queue";
import { openPdf } from "../pdf/openPdf";
import { isMac } from "../platform";
import { makeFile, OUT_MIME, type OutDeps, type OutFmt, type PageSetup } from "./export";
import { fontCss } from "./fonts";

/** The pages one under the other at 144 dpi; `trim`: the empty foot of the last page is cut off. */
async function longPicture(pdf: Uint8Array, trim: boolean): Promise<Uint8Array> {
  const { renderPagePixels } = await import("../convert/fromPdf");
  const doc = await openPdf(pdf, undefined, { owned: true });
  try {
    const first = await (await doc.getPage(1)).getViewport({ scale: 1 });
    // Canvases end at about 16,000 px in some webviews: a long document gets a lower resolution.
    const dpi = Math.max(48, Math.min(144, Math.floor((15500 * 72) / (first.height * doc.numPages))));
    const pages: { rgba: Uint8ClampedArray; w: number; h: number }[] = [];
    for (let i = 0; i < doc.numPages; i++) pages.push(await renderPagePixels(doc, i, dpi));
    const last = pages[pages.length - 1];
    if (trim) {
      const same = (o: number) => last.rgba[o] === last.rgba[0] && last.rgba[o + 1] === last.rgba[1] && last.rgba[o + 2] === last.rgba[2];
      let end = last.h - 1;
      while (end > 40) {
        let empty = true;
        for (let x = 0; x < last.w && empty; x++) empty = same((end * last.w + x) * 4);
        if (!empty) break;
        end--;
      }
      const h = Math.min(last.h, end + Math.round(dpi * 0.6));
      pages[pages.length - 1] = { rgba: last.rgba.slice(0, last.w * h * 4), w: last.w, h };
    }
    const c = document.createElement("canvas");
    c.width = Math.max(...pages.map((p) => p.w));
    c.height = pages.reduce((s, p) => s + p.h, 0);
    const g = c.getContext("2d")!;
    let y = 0;
    for (const p of pages) {
      g.putImageData(new ImageData(p.rgba as Uint8ClampedArray<ArrayBuffer>, p.w, p.h), 0, y);
      y += p.h;
    }
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/png"));
    c.width = c.height = 0;
    if (!blob) throw new Error("encode");
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    doc.loadingTask.destroy().catch(() => {});
  }
}

export const outDeps: OutDeps = { printPdf, fontCss, longPicture };

const safeName = (title: string, fallback: string) => title.replace(/[\\/:*?"<>|\n\r\t]+/g, " ").trim().slice(0, 100) || fallback;

/** Makes the file and saves it as a new one. `dir`: "" for the usual folder. */
export async function exportFile(fmt: OutFmt, title: string, fallback: string, html: string, setup: PageSetup, dir = ""): Promise<Saved> {
  const name = safeName(title, fallback);
  // macOS has no print engine in the app: an installed LibreOffice turns the Word file into the PDF.
  if (fmt === "pdf" && isMac() && (await officeStatus().catch(() => NO_OFFICE)).installed) {
    const docx = await makeFile("docx", name, html, setup, outDeps);
    const tmp = await invoke<string>("temp_dir");
    try {
      return await officeConvert(await writeNew(docx, tmp, `${name}.docx`), "pdf", `${name}.pdf`, dir, new AbortController().signal);
    } finally {
      invoke("remove_temp_dir", { path: tmp }).catch(() => {});
    }
  }
  return saveOutput(await makeFile(fmt, name, html, setup, outDeps), `${name}.${fmt}`, dir, OUT_MIME[fmt]);
}
