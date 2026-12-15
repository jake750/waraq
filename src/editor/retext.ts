// What "Edit text" needs from the browser to set a paragraph like the page: the name of the font it
// is set in, its ink and paper colours, and a size at which the app's face fits its lines.
import type { PDFPageProxy } from "pdfjs-dist";
import { pageCanvas } from "../pdf/pageCanvas";
import { fitSize, inkAndPaper, type Paragraph } from "./paragraphs";
import type { Rect, Rgb } from "./marks";

export const NASKH = '"Noto Naskh Arabic", serif';
export const FONT_UI = '"IBM Plex Sans Arabic", sans-serif';

/** The name of the font most of an area's text is set in ("" when unknown). */
export async function fontNameIn(page: PDFPageProxy, box: Rect): Promise<string> {
  try {
    const tc = await page.getTextContent();
    const count = new Map<string, number>();
    for (const it of tc.items) {
      if (!("str" in it) || !it.str.trim()) continue;
      const [x, y] = [it.transform[4], it.transform[5]];
      if (x >= box.x - 2 && x <= box.x + box.w + 2 && y >= box.y - 2 && y <= box.y + box.h + 2) count.set(it.fontName, (count.get(it.fontName) ?? 0) + it.str.length);
    }
    const top = [...count].sort((a, b) => b[1] - a[1])[0]?.[0];
    // Fonts reach `commonObjs` while the page is drawn (the result is cached by pdf.js).
    if (top && !page.commonObjs.has(top)) await page.getOperatorList();
    const font = top && page.commonObjs.has(top) ? (page.commonObjs.get(top) as { name?: string }) : null;
    return font?.name ?? "";
  } catch {
    return "";
  }
}

/** The paragraph's size and spacing in the app's face, measured so its lines fit (see `fitSize`). */
export async function fittedSize(para: Paragraph, face: "sans" | "naskh", bold: boolean): Promise<{ size: number; lh: number }> {
  try {
    const font = `${bold ? 700 : 400} ${para.size}px ${face === "naskh" ? NASKH : FONT_UI}`;
    await document.fonts?.load(font, para.text);
    const ctx = document.createElement("canvas").getContext("2d");
    if (!ctx) return { size: para.size, lh: para.lh };
    ctx.font = font;
    return fitSize(
      para.size,
      para.lh,
      para.parts.map((t, i) => ({ page: para.lines[i].w - 2, ours: ctx.measureText(t).width })),
    );
  } catch {
    return { size: para.size, lh: para.lh };
  }
}

const PLAIN = { ink: [0, 0, 0] as Rgb, paper: [1, 1, 1] as Rgb };

/** The page drawn once, small; then the ink and paper colours of any area of it. Free with `done`. */
export async function pageColours(page: PDFPageProxy): Promise<{ at(r: Rect): { ink: Rgb; paper: Rgb }; done(): void }> {
  const scale = 1.5;
  const vp = page.getViewport({ scale });
  const c = pageCanvas();
  c.width = Math.ceil(vp.width);
  c.height = Math.ceil(vp.height);
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) return { at: () => PLAIN, done() {} };
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  await page.render({ canvas: c, canvasContext: ctx, viewport: vp } as never).promise;
  return {
    at(r) {
      // PDF user space → canvas pixels (the viewport turns and flips as pdf.js draws).
      const [x0, y0] = vp.convertToViewportPoint(r.x, r.y + r.h);
      const [x1, y1] = vp.convertToViewportPoint(r.x + r.w, r.y);
      const x = Math.max(0, Math.floor(Math.min(x0, x1)));
      const y = Math.max(0, Math.floor(Math.min(y0, y1)));
      const w = Math.min(c.width - x, Math.ceil(Math.abs(x1 - x0)));
      const h = Math.min(c.height - y, Math.ceil(Math.abs(y1 - y0)));
      if (w < 1 || h < 1) return PLAIN;
      try {
        return inkAndPaper(ctx.getImageData(x, y, w, h).data);
      } catch {
        return PLAIN;
      }
    },
    done() {
      c.width = c.height = 0;
    },
  };
}
