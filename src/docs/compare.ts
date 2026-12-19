// Two texts compared: the second one, with what it added and removed as suggested edits. Paragraphs
// are matched first, then the words inside those that changed.

import { eachNode, plainOf, type Rich } from "../write/engine";

type Op<T> = { kind: "same" | "add" | "del"; a?: T; b?: T };
/** The shortest way from one list to the other (longest common run), in order. */
export function diffList<T>(a: T[], b: T[], key: (x: T) => string): Op<T>[] {
  const [ka, kb] = [a.map(key), b.map(key)];
  let s = 0;
  while (s < a.length && s < b.length && ka[s] === kb[s]) s++;
  let [ea, eb] = [a.length, b.length];
  while (ea > s && eb > s && ka[ea - 1] === kb[eb - 1]) {
    ea--;
    eb--;
  }
  const [n, m] = [ea - s, eb - s];
  const out: Op<T>[] = a.slice(0, s).map((x, i) => ({ kind: "same", a: x, b: b[i] }));
  if (n * m > 4_000_000) {
    // Two long texts with nothing in common in the middle: said as one removed and one added.
    for (let i = s; i < ea; i++) out.push({ kind: "del", a: a[i] });
    for (let j = s; j < eb; j++) out.push({ kind: "add", b: b[j] });
  } else {
    const w = m + 1;
    const len = new Uint32Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) len[i * w + j] = ka[s + i] === kb[s + j] ? len[(i + 1) * w + j + 1] + 1 : Math.max(len[(i + 1) * w + j], len[i * w + j + 1]);
    let [i, j] = [0, 0];
    while (i < n || j < m) {
      if (i < n && j < m && ka[s + i] === kb[s + j]) out.push({ kind: "same", a: a[s + i++], b: b[s + j++] });
      else if (i < n && (j >= m || len[(i + 1) * w + j] >= len[i * w + j + 1])) out.push({ kind: "del", a: a[s + i++] });
      else out.push({ kind: "add", b: b[s + j++] });
    }
  }
  for (let i = ea; i < a.length; i++) out.push({ kind: "same", a: a[i], b: b[i - ea + eb] });
  return out;
}

const isLine = (n: Rich) => n.type === "paragraph" || n.type === "heading";
const words = (n: Rich): Rich[] =>
  (n.content ?? []).flatMap((c): Rich[] => (c.type !== "text" ? [c] : (c.text?.match(/\s+|[\p{L}\p{N}\p{M}]+|[^\s\p{L}\p{N}\p{M}]/gu) ?? []).map((text) => ({ ...c, text }))));
const key = (n: Rich) => (n.type === "text" ? n.text! : JSON.stringify([n.type, n.attrs]));

/** `next` with its differences from `before` marked. */
export function compareDocs(before: Rich, next: Rich, at = Date.now()): { doc: Rich; changes: number } {
  let changes = 0;
  const mark = (n: Rich, type: "insertion" | "deletion", id: string): Rich => {
    if (n.type === "text" || !n.content) return n.type === "text" ? { ...n, marks: [...(n.marks ?? []).filter((m) => m.type !== "insertion" && m.type !== "deletion"), { type, attrs: { id, at } }] } : n;
    return { ...n, content: n.content.map((c) => mark(c, type, id)) };
  };
  const id = () => `c${++changes}`;
  const merge = (a: Rich, b: Rich): Rich => {
    const out: Rich[] = [];
    let now: string | null = null;
    for (const o of diffList(words(a), words(b), key)) {
      if (o.kind === "same") {
        now = null;
        out.push(o.b!);
      } else out.push(mark((o.a ?? o.b)!, o.kind === "add" ? "insertion" : "deletion", (now ??= id())));
    }
    return { ...b, content: out };
  };
  const line = (n: Rich) => `${n.type}${plainOf({ type: "doc", content: [n] })}`;
  const blocks = (a: Rich[], b: Rich[]): Rich[] => {
    const out: Rich[] = [];
    let gone: Rich[] = [];
    const flush = () => {
      for (const g of gone) out.push(mark(g, "deletion", id()));
      gone = [];
    };
    for (const o of diffList(a, b, line)) {
      if (o.kind === "del") gone.push(o.a!);
      else if (o.kind === "same") {
        flush();
        out.push(o.b!);
      } else if (gone.length && isLine(gone[0]) && isLine(o.b!) && alike(gone[0], o.b!)) out.push(merge(gone.shift()!, o.b!));
      else if (gone[0]?.type === "turned" && o.b!.type === "turned") out.push({ ...o.b, content: blocks(gone.shift()!.content ?? [], o.b!.content ?? []) });
      else out.push(mark(o.b!, "insertion", id()));
    }
    flush();
    return out;
  };
  const content = blocks(before.content ?? [], next.content ?? []);
  return { doc: { ...next, content: content.length ? content : [{ type: "paragraph" }] }, changes };
}

/** Whether two lines are one line edited, rather than two different ones. */
function alike(a: Rich, b: Rich): boolean {
  const bag = (n: Rich) => {
    const s = new Set<string>();
    eachNode(n, (x) => x.type === "text" && x.text!.match(/[\p{L}\p{N}\p{M}]+/gu)?.forEach((w) => s.add(w)));
    return s;
  };
  const [x, y] = [bag(a), bag(b)];
  let both = 0;
  for (const w of x) if (y.has(w)) both++;
  return both * 3 >= Math.min(x.size, y.size);
}
