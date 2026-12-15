// Words and characters in a document's text (Info panel).

/** Words (runs of letters or digits, Arabic or Latin) and characters other than spaces. */
export function countText(text: string): { words: number; chars: number } {
  const words = text.match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}'’\-_.]*/gu)?.length ?? 0;
  return { words, chars: text.replace(/\s/g, "").length };
}
