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
