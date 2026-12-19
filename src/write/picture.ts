// Changes to a picture in the text: cropped, turned, lighter, fainter. The result is drawn into a new
// picture, so every file format shows it; the first one is kept beside it to go back to.

export type PicEdit = { /** Cut from each side (top, right, bottom, left), as parts of the picture. */ crop: [number, number, number, number]; turn: 0 | 90 | 180 | 270; /** Percent; 100 is as it was. */ bright: number; contrast: number; alpha: number };
export const NO_EDIT: PicEdit = { crop: [0, 0, 0, 0], turn: 0, bright: 100, contrast: 100, alpha: 100 };
const within = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);

export function readEdit(s: unknown): PicEdit {
  try {
    const v = JSON.parse(String(s ?? "{}")) as Partial<PicEdit>;
    const crop = [0, 1, 2, 3].map((i) => within(v.crop?.[i], 0, 0.95, 0)) as PicEdit["crop"];
    if (crop[0] + crop[2] > 0.95) crop[0] = crop[2] = 0;
    if (crop[1] + crop[3] > 0.95) crop[1] = crop[3] = 0;
    return { crop, turn: ([0, 90, 180, 270] as const).find((t) => t === v.turn) ?? 0, bright: within(v.bright, 0, 200, 100), contrast: within(v.contrast, 0, 200, 100), alpha: within(v.alpha, 5, 100, 100) };
  } catch {
    return NO_EDIT;
  }
}
export const isEdited = (e: PicEdit) => JSON.stringify(e) !== JSON.stringify(NO_EDIT);

/** Moves one corner (or the whole box, "move") of a crop by a part of the picture. */
export function dragCrop(c: PicEdit["crop"], corner: "tl" | "tr" | "bl" | "br" | "move", dx: number, dy: number): PicEdit["crop"] {
  const [t, r, b, l] = c;
  const MIN = 0.05;
  const lim = (v: number, hi: number) => Math.min(Math.max(0, v), hi);
  if (corner === "move") {
    const x = Math.min(r, Math.max(-l, dx));
    const y = Math.min(b, Math.max(-t, dy));
    return [t + y, r - x, b - y, l + x];
  }
  return [
    corner[0] === "t" ? lim(t + dy, 1 - b - MIN) : t,
    corner[1] === "r" ? lim(r - dx, 1 - l - MIN) : r,
    corner[0] === "b" ? lim(b - dy, 1 - t - MIN) : b,
    corner[1] === "l" ? lim(l + dx, 1 - r - MIN) : l,
  ];
}

export async function bakePicture(src: string, e: PicEdit): Promise<string> {
  const img = new Image();
  img.src = src;
  await img.decode();
  const [t, r, b, l] = e.crop;
  const [sw, sh] = [img.naturalWidth * (1 - l - r), img.naturalHeight * (1 - t - b)];
  const flat = e.turn % 180 === 0;
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(flat ? sw : sh));
  c.height = Math.max(1, Math.round(flat ? sh : sw));
  const g = c.getContext("2d")!;
  g.translate(c.width / 2, c.height / 2);
  g.rotate((e.turn * Math.PI) / 180);
  g.globalAlpha = e.alpha / 100;
  g.drawImage(img, img.naturalWidth * l, img.naturalHeight * t, sw, sh, -sw / 2, -sh / 2, sw, sh);
  if (e.bright !== 100 || e.contrast !== 100) {
    // By hand: older WebViews have no canvas filters.
    const px = g.getImageData(0, 0, c.width, c.height);
    const [k, m] = [e.bright / 100, e.contrast / 100];
    const to = Uint8ClampedArray.from({ length: 256 }, (_, v) => (v * k - 127.5) * m + 127.5);
    for (let i = 0; i < px.data.length; i += 4) for (let j = 0; j < 3; j++) px.data[i + j] = to[px.data[i + j]];
    g.putImageData(px, 0, 0);
  }
  return e.alpha < 100 || !/^data:image\/jpe?g/i.test(src) ? c.toDataURL("image/png") : c.toDataURL("image/jpeg", 0.92);
}
