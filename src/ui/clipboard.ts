// Copying text: the async Clipboard API where there is one, else a hidden textarea and
// execCommand (older Android WebViews, or a page that isn't focused).

type ClipboardApi = { writeText(text: string): Promise<void> };

/** Puts `text` on the clipboard; rejects when neither way works. */
export async function copyText(text: string, api: ClipboardApi | null | undefined = typeof navigator !== "undefined" ? navigator.clipboard : null, doc: Document = document): Promise<void> {
  try {
    if (api?.writeText) return await api.writeText(text);
  } catch {
    /* fall through to the old way */
  }
  const area = doc.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  doc.body.append(area);
  const had = doc.activeElement as HTMLElement | null;
  area.select();
  let ok = false;
  try {
    ok = doc.execCommand("copy");
  } finally {
    area.remove();
    had?.focus?.();
  }
  if (!ok) throw new Error("copy");
}
