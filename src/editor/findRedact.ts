// Find and redact: every place a word or phrase appears becomes a redaction box, so it is taken
// out of the file on saving (with what else is under the box).
import { findMatches, type PageLayout } from "../text/search";
import { matchRects } from "../reader/highlight";
import { newId, type Mark } from "./marks";

/** Redaction boxes over every match of `query` (Arabic and case folded, as in search), one per line. */
export function redactionsFor(layouts: PageLayout[], query: string): Mark[] {
  const q = query.trim();
  if (!q) return [];
  const matches = findMatches(
    layouts.map((l) => l.text),
    q,
    { loose: true, caseSensitive: false },
  );
  return matches.flatMap((m) =>
    matchRects(layouts[m.page], m, false).map(
      (r): Mark => ({ id: newId(), page: m.page, kind: "rect", color: [0, 0, 0], width: 0, fill: 1, redact: true, a: [r.x - 0.5, r.y - 0.5], b: [r.x + r.w + 0.5, r.y + r.h + 0.5] }),
    ),
  );
}
