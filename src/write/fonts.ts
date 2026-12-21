// The typefaces offered in Notes and Docs. All are bundled with the app, so text looks the same on
// every device; a printed page gets the ones it uses embedded (its CSP lets nothing be fetched).
import "@fontsource/noto-naskh-arabic/400.css";
import "@fontsource/noto-naskh-arabic/700.css";
import "@fontsource/aref-ruqaa/400.css";
import "@fontsource/aref-ruqaa/700.css";
import plexAr from "@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-400-normal.woff2?url";
import plexLat from "@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-latin-400-normal.woff2?url";
import plexArB from "@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-700-normal.woff2?url";
import plexLatB from "@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-latin-700-normal.woff2?url";
import naskhAr from "@fontsource/noto-naskh-arabic/files/noto-naskh-arabic-arabic-400-normal.woff2?url";
import naskhLat from "@fontsource/noto-naskh-arabic/files/noto-naskh-arabic-latin-400-normal.woff2?url";
import naskhArB from "@fontsource/noto-naskh-arabic/files/noto-naskh-arabic-arabic-700-normal.woff2?url";
import naskhLatB from "@fontsource/noto-naskh-arabic/files/noto-naskh-arabic-latin-700-normal.woff2?url";
import ruqaaAr from "@fontsource/aref-ruqaa/files/aref-ruqaa-arabic-400-normal.woff2?url";
import ruqaaLat from "@fontsource/aref-ruqaa/files/aref-ruqaa-latin-400-normal.woff2?url";
import ruqaaArB from "@fontsource/aref-ruqaa/files/aref-ruqaa-arabic-700-normal.woff2?url";
import ruqaaLatB from "@fontsource/aref-ruqaa/files/aref-ruqaa-latin-700-normal.woff2?url";
import { whenIdle } from "../ui/idle";
import { blobUrl } from "./media";

/** `files`: [arabic, latin] for regular and bold; none for faces every system has. */
export type Face = { id: "sans" | "naskh" | "ruqaa" | "serif" | "arial" | "mono"; family: string; files?: [string, string][] };
export const FACES: Face[] = [
  { id: "sans", family: "IBM Plex Sans Arabic", files: [[plexAr, plexLat], [plexArB, plexLatB]] },
  { id: "naskh", family: "Noto Naskh Arabic", files: [[naskhAr, naskhLat], [naskhArB, naskhLatB]] },
  { id: "ruqaa", family: "Aref Ruqaa", files: [[ruqaaAr, ruqaaLat], [ruqaaArB, ruqaaLatB]] },
  { id: "serif", family: "Times New Roman" },
  { id: "arial", family: "Arial" },
  { id: "mono", family: "Courier New" },
];
export const DEFAULT_FACE = FACES[0];

/** Well-known faces a device may have besides ours. */
const COMMON = ["Amiri", "Arabic Typesetting", "Cairo", "Calibri", "Cambria", "Dubai", "Garamond", "Georgia", "Geeza Pro", "Helvetica Neue", "Sakkal Majalla", "Segoe UI", "Simplified Arabic", "Tahoma", "Tajawal", "Traditional Arabic", "Verdana"];
const FALLBACKS = ["monospace", "serif", "sans-serif"];
/** Whether the device draws this text in this face itself: a face it lacks, or one without those
    letters, measures exactly like what it falls back to. */
export function drawsIn(family: string, text: string, width: (font: string, text: string) => number): boolean {
  return FALLBACKS.some((f) => width(`"${family}", ${f}`, text) !== width(f, text));
}
// No space: a face without Arabic still draws its own space, and would pass for one that has it.
const LETTERS = "أبجدهوز";
let pen: CanvasRenderingContext2D | null | undefined;
const widthOf = (font: string, text: string) => {
  pen ??= document.createElement("canvas").getContext("2d");
  if (!pen) return 0;
  pen.font = `40px ${font}`;
  return pen.measureText(text).width;
};
const found: string[] = [];
let tried = 0;
/** Tries the next face. The first use of one makes the system load it: that can take a tenth of a second. */
function tryFace(): void {
  const f = COMMON[tried++];
  if (!drawsIn(f, "mmWilQ", widthOf) && !drawsIn(f, LETTERS, widthOf)) return;
  found.push(f);
  writesArabic(f);
}
/** Those of them this device really has. `all`: a list of them is on screen, so the ones not tried yet are tried now. */
export function deviceFaces(all: boolean): string[] {
  while (all && tried < COMMON.length) tryFace();
  return found;
}
/** Tries them one at a time while the app is quiet, so opening a document never waits for them. Returns a cancel. */
export function warmFaces(): () => void {
  let stop = () => {};
  const next = (after: number) => {
    if (tried < COMMON.length) stop = whenIdle(() => (tried < COMMON.length && tryFace(), next(60)), after);
  };
  next(1500);
  return () => stop();
}

const arabic = new Map<string, boolean>();
/** Whether a face has Arabic letters of its own. Ours do, and may not be loaded yet to be measured. */
export function writesArabic(family: string): boolean {
  if (FACES.some((f) => f.files && f.family === family)) return true;
  // Windows and macOS draw Arabic with these two where a face has none, so measuring cannot tell them apart.
  if (family === "Arial" || family === "Times New Roman") return /Windows|Mac OS/.test(navigator.userAgent);
  if (!arabic.has(family)) arabic.set(family, drawsIn(family, LETTERS, widthOf));
  return arabic.get(family)!;
}

const ARABIC = "U+0600-06FF, U+0750-077F, U+0870-088E, U+0890-0891, U+0897-08E1, U+08E3-08FF, U+200C-200E, U+2010-2011, U+204F, U+2E41, U+FB50-FDFF, U+FE70-FEFC";

/** `@font-face` rules, files inside, for the bundled families named in `html` (and `base`). */
export async function fontCss(html: string, base: string): Promise<string> {
  const used = FACES.filter((f) => f.files && (f.family === base || html.includes(f.family)));
  const rules = used.flatMap((f) =>
    f.files!.flatMap(([ar, lat], bold) =>
      [lat, ar].map(async (url, isAr) => {
        const data = await blobUrl(await (await fetch(url)).blob());
        return `@font-face { font-family: "${f.family}"; font-weight: ${bold ? 700 : 400}; src: url(${data.replace(/^data:[^;]*/, "data:font/woff2")}) format("woff2");${isAr ? ` unicode-range: ${ARABIC};` : ""} }`;
      }),
    ),
  );
  return (await Promise.all(rules)).join("\n");
}
