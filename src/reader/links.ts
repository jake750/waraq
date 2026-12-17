import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import { destOf } from "./outline";

/**
 * A link area in PDF user space: a web/mail address or a page in this document, or a sticky
 * note (`note`, its text: the reader shows it when the note's icon is tapped).
 */
export type PageLink = { rect: [number, number, number, number]; url?: string; page?: number; top?: number; note?: string };

/** Only web and mail links leave the app; anything else (javascript:, file:, app schemes, user:password@) is dropped. */
export function safeUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  try {
    const u = new URL(raw.trim());
    // "https://bank.example@evil.example/" shows one site and opens another: refuse sign-in parts.
    if (u.username || u.password) return null;
    // Some mail apps attach the local file a mailto: link names (?attach=C:\…): such links are dropped.
    if (u.protocol === "mailto:" && /[?&](attach|attachment)=/i.test(u.search)) return null;
    return u.protocol === "https:" || u.protocol === "http:" || u.protocol === "mailto:" ? u.href : null;
  } catch {
    return null;
  }
}

type Annot = { subtype?: string; rect?: number[]; url?: string; unsafeUrl?: string; dest?: string | unknown[] | null; contents?: string; contentsObj?: { str?: string } };

export async function pageLinks(doc: PDFDocumentProxy, page: PDFPageProxy): Promise<PageLink[]> {
  const annots = (await page.getAnnotations({ intent: "display" })) as Annot[];
  const out: PageLink[] = [];
  for (const a of annots) {
    if (!a.rect || a.rect.length !== 4) continue;
    const rect = a.rect as PageLink["rect"];
    if (a.subtype === "Text") {
      const note = (a.contentsObj?.str ?? a.contents ?? "").trim();
      if (note) out.push({ rect, note });
      continue;
    }
    if (a.subtype !== "Link") continue;
    const url = safeUrl(a.url ?? a.unsafeUrl);
    if (url) out.push({ rect, url });
    else if (a.dest) {
      const to = await destOf(doc, a.dest);
      if (to) out.push({ rect, ...to });
    }
  }
  return out;
}

/** Opens a web or mail link outside the app (the system browser or mail app). */
export async function openLink(url: string) {
  if ("__TAURI_INTERNALS__" in window) {
    const { openUrl } = await import("@tauri-apps/plugin-opener");
    await openUrl(url);
  } else window.open(url, "_blank", "noopener");
}
