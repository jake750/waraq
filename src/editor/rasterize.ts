// A page drawn as a JPEG, upright (its own turn left out), for redaction's fallback.
import { openPdf } from "../pdf/openPdf";
import { pageCanvas } from "../pdf/pageCanvas";

/** Dots per inch of the picture; lowered for very large pages. */
const DPI = 200;
const MAX_PIXELS = 24e6;

export async function rasterizePage(bytes: Uint8Array, pageIndex: number): Promise<Uint8Array> {
  const doc = await openPdf(bytes); // openPdf copies: the caller's bytes stay whole
  try {
    const page = await doc.getPage(pageIndex + 1);
    const base = page.getViewport({ scale: 1, rotation: 0 });
    let scale = DPI / 72;
    const px = base.width * base.height * scale * scale;
    if (px > MAX_PIXELS) scale *= Math.sqrt(MAX_PIXELS / px);
    const vp = page.getViewport({ scale, rotation: 0 });
    const c = pageCanvas();
    c.width = Math.ceil(vp.width);
    c.height = Math.ceil(vp.height);
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    // Annotations are left off: redaction already took the ones under the boxes away.
    await page.render({ canvas: c, canvasContext: ctx, viewport: vp, annotationMode: 0 } as never).promise;
    const blob = await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("encode"))), "image/jpeg", 0.9));
    c.width = c.height = 0;
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    doc.loadingTask.destroy().catch(() => {});
  }
}
