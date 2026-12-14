// The editor's fonts (bundled with the app, nothing downloaded). IBM Plex Sans Arabic is the
// default; Noto Naskh Arabic and the bold weights are there so text taken from a page ("Edit
// text") is set in a face like the page's own. Each family's "arabic" and "latin" files together
// cover Arabic, English and digits; only the faces a file needs are fetched.
import arabicUrl from "@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-400-normal.woff?url";
import latinUrl from "@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-latin-400-normal.woff?url";
import arabicBoldUrl from "@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-700-normal.woff?url";
import latinBoldUrl from "@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-latin-700-normal.woff?url";
import naskhUrl from "@fontsource/noto-naskh-arabic/files/noto-naskh-arabic-arabic-400-normal.woff?url";
import naskhLatinUrl from "@fontsource/noto-naskh-arabic/files/noto-naskh-arabic-latin-400-normal.woff?url";
import naskhBoldUrl from "@fontsource/noto-naskh-arabic/files/noto-naskh-arabic-arabic-700-normal.woff?url";
import naskhLatinBoldUrl from "@fontsource/noto-naskh-arabic/files/noto-naskh-arabic-latin-700-normal.woff?url";
import { faceKey, type FaceKey, type Mark } from "./marks";
import type { EditorFonts, FontPair } from "./write";

const URLS: Record<FaceKey | "base", [string, string]> = {
  base: [arabicUrl, latinUrl],
  "sans-bold": [arabicBoldUrl, latinBoldUrl],
  naskh: [naskhUrl, naskhLatinUrl],
  "naskh-bold": [naskhBoldUrl, naskhLatinBoldUrl],
};

const loading = new Map<string, Promise<FontPair>>();
const get = async (url: string) => new Uint8Array(await (await fetch(url)).arrayBuffer());
const pair = (key: FaceKey | "base"): Promise<FontPair> => {
  let p = loading.get(key);
  if (!p) {
    p = Promise.all(URLS[key].map(get)).then(([arabic, latin]) => ({ arabic, latin }));
    loading.set(key, p);
    p.catch(() => loading.delete(key));
  }
  return p;
};

/** The default fonts, plus the faces `marks` use. */
export async function editorFonts(marks: Mark[] = []): Promise<EditorFonts> {
  const keys = [...new Set(marks.map((m) => (m.kind === "text" ? faceKey(m) : null)).filter((k): k is FaceKey => !!k))];
  const [base, ...rest] = await Promise.all([pair("base"), ...keys.map(pair)]);
  return { ...base, faces: Object.fromEntries(keys.map((k, i) => [k, rest[i]])) };
}
