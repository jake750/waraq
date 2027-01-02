// Pictures and recordings put into notes and documents, kept inside them as data: URLs.

/** Longest side of a stored picture: sharp on a full A4 width, without a phone photo's 10 MB. */
export const MAX_SIDE = 1800;

export const fitSide = (w: number, h: number, max = MAX_SIDE): [number, number] => {
  const k = Math.min(1, max / Math.max(w, h));
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
};

export const blobUrl = (b: Blob): Promise<string> =>
  new Promise((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(r.result as string);
    r.onerror = () => no(r.error);
    r.readAsDataURL(b);
  });

/** A picture file as a data: URL: turned upright (EXIF), shrunk, PNG kept only when it has see-through parts. */
export async function pictureUrl(file: Blob): Promise<string> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    if (file.size < 400_000 && Math.max(bmp.width, bmp.height) <= MAX_SIDE && /png|jpeg|gif/.test(file.type)) return await blobUrl(file);
    const [w, h] = fitSide(bmp.width, bmp.height);
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d")!;
    g.drawImage(bmp, 0, 0, w, h);
    let clear = false;
    if (!/jpe?g/.test(file.type)) {
      const d = g.getImageData(0, 0, w, h).data;
      for (let i = 3; i < d.length && !clear; i += 4) clear = d[i] < 250;
    }
    const url = clear ? c.toDataURL("image/png") : c.toDataURL("image/jpeg", 0.86);
    c.width = c.height = 0;
    return url;
  } finally {
    bmp.close();
  }
}

/** The bytes and type behind a data: URL (null when it is not one). */
export function dataUrlBytes(url: string): { bytes: Uint8Array; mime: string } | null {
  const m = /^data:([^;,]+)[^,]*;base64,(.*)$/s.exec(url);
  if (!m) return null;
  const bin = atob(m[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { bytes, mime: m[1] };
}

const EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp", "audio/webm": "webm", "audio/mp4": "m4a", "audio/ogg": "ogg" };
export const extOf = (mime: string) => EXT[mime] ?? "bin";

let picking = 0;
/** The system's picker or camera is in front (the app is hidden, but not left). */
export const isPicking = () => picking > 0;

/**
 * The picture itself, in memory: on Android a picked file may stop being readable a moment later, and the
 * scanner reads it again for its preview and for the PDF. One that can't be read stays as it is (the caller says so).
 */
const hold = (f: File): Promise<File> => f.arrayBuffer().then((b) => new File([b], f.name, { type: f.type, lastModified: f.lastModified }), () => f);

/** Lets the user choose files with the system's picker (`camera`: take a photo, on phones). */
export function pickBlobs(accept: string, opts: { multiple?: boolean; camera?: boolean } = {}): Promise<File[]> {
  picking++;
  return new Promise<File[]>((ok) => {
    const i = document.createElement("input");
    i.type = "file";
    i.accept = accept;
    i.multiple = !!opts.multiple;
    if (opts.camera) i.setAttribute("capture", "environment");
    i.onchange = () => {
      const files = [...(i.files ?? [])];
      ok(accept === "image/*" ? Promise.all(files.map(hold)) : files);
    };
    i.oncancel = () => ok([]);
    i.click();
  }).finally(() => void setTimeout(() => picking--, 1500));
}
