// A small DER/BER reader for signatures and certificates. Each node keeps its offsets, so the exact
// bytes that were signed (signed attributes, a certificate's key) can be cut out of the original.

export type Node = {
  /** The first identifier byte (class, constructed bit and low tag number), e.g. 0x30 for SEQUENCE. */
  tag: number;
  /** Offset of the identifier byte. */
  start: number;
  /** Offset of the contents. */
  body: number;
  /** Offset just past the node (past the end-of-contents marker for indefinite lengths). */
  end: number;
  /** For constructed nodes. */
  kids: Node[];
};

export class DerError extends Error {}

/** Parses the node at `at`. */
export function parse(b: Uint8Array, at = 0): Node {
  if (at + 2 > b.length) throw new DerError("truncated");
  const tag = b[at];
  let i = at + 1;
  if ((tag & 0x1f) === 0x1f) while (b[i++] & 0x80) if (i >= b.length) throw new DerError("tag");
  let len = b[i++];
  let indefinite = false;
  if (len === 0x80) indefinite = true;
  else if (len & 0x80) {
    const n = len & 0x7f;
    if (n > 4) throw new DerError("length");
    len = 0;
    for (let k = 0; k < n; k++) len = len * 256 + b[i++];
  }
  const body = i;
  const constructed = (tag & 0x20) !== 0;
  const kids: Node[] = [];
  if (indefinite) {
    if (!constructed) throw new DerError("indefinite primitive");
    let p = body;
    while (!(b[p] === 0 && b[p + 1] === 0)) {
      const k = parse(b, p);
      kids.push(k);
      p = k.end;
      if (p + 2 > b.length) throw new DerError("unterminated");
    }
    return { tag, start: at, body, end: p + 2, kids };
  }
  const end = body + len;
  if (end > b.length) throw new DerError("truncated");
  if (constructed) {
    let p = body;
    while (p < end) {
      const k = parse(b, p);
      kids.push(k);
      p = k.end;
    }
  }
  return { tag, start: at, body, end, kids };
}

/** The node's contents (for a constructed string, its pieces joined). */
export function content(b: Uint8Array, n: Node): Uint8Array {
  if (!n.kids.length || (n.tag & 0x20) === 0) return b.subarray(n.body, n.end);
  const parts = n.kids.map((k) => content(b, k));
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) out.set(p, (o += p.length) - p.length);
  return out;
}

/** The node's whole encoding. */
export const whole = (b: Uint8Array, n: Node) => b.subarray(n.start, n.end);

export function oid(b: Uint8Array, n: Node): string {
  const v = b.subarray(n.body, n.end);
  if (!v.length) return "";
  const parts = [Math.floor(Math.min(v[0], 80) / 40), v[0] - Math.floor(Math.min(v[0], 80) / 40) * 40];
  let acc = 0;
  for (let i = 1; i < v.length; i++) {
    acc = acc * 128 + (v[i] & 0x7f);
    if (!(v[i] & 0x80)) {
      parts.push(acc);
      acc = 0;
    }
  }
  return parts.join(".");
}

/** A directory string or time as text (UTF-8, printable, IA5, BMP, T61). */
export function text(b: Uint8Array, n: Node): string {
  const v = content(b, n);
  if (n.tag === 0x1e) {
    let s = "";
    for (let i = 0; i + 1 < v.length; i += 2) s += String.fromCharCode((v[i] << 8) | v[i + 1]);
    return s;
  }
  if (n.tag === 0x0c) return new TextDecoder().decode(v);
  return String.fromCharCode(...v);
}

/** UTCTime or GeneralizedTime. */
export function time(b: Uint8Array, n: Node): Date | undefined {
  const s = text(b, n);
  const m = /^(\d{2}|\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?(?:\.\d+)?(Z|[+-]\d{4})?$/.exec(s);
  if (!m) return undefined;
  let y = Number(m[1]);
  if (m[1].length === 2) y += y < 50 ? 2000 : 1900;
  const utc = Date.UTC(y, Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6] ?? 0));
  const z = m[7];
  const off = !z || z === "Z" ? 0 : (z[0] === "-" ? -1 : 1) * (Number(z.slice(1, 3)) * 60 + Number(z.slice(3))) * 60000;
  return new Date(utc - off);
}

export const equal = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);
