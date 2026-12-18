// Equations written in a small part of LaTeX (\frac, \sqrt, ^, _, \sum, Greek letters …), read into a
// tree and given back as MathML (the page, PDF, HTML, EPUB), plain characters (TXT, ODT) or, in
// toDocx.ts, Word's own equations. No library: what is not known is shown as it was typed.

export type M =
  | { t: "row"; c: M[] }
  /** A letter, a number, a sign, words. */
  | { t: "i" | "n" | "o" | "txt"; s: string }
  | { t: "frac"; a: M; b: M }
  | { t: "root"; a: M; n: M | null }
  /** `big`: what hangs on it goes above and below (a sum), not beside it. */
  | { t: "scr"; base: M; sub: M | null; sup: M | null; big: boolean };

const LETTERS: Record<string, string> = {
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", zeta: "ζ", eta: "η", theta: "θ", iota: "ι", kappa: "κ", lambda: "λ", mu: "μ", nu: "ν", xi: "ξ", pi: "π", rho: "ρ", sigma: "σ", tau: "τ", phi: "φ", chi: "χ", psi: "ψ", omega: "ω",
  Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Xi: "Ξ", Pi: "Π", Sigma: "Σ", Phi: "Φ", Psi: "Ψ", Omega: "Ω", infty: "∞", partial: "∂", nabla: "∇", emptyset: "∅", hbar: "ℏ", ell: "ℓ",
};
const SIGNS: Record<string, string> = {
  times: "×", div: "÷", cdot: "·", pm: "±", mp: "∓", le: "≤", leq: "≤", ge: "≥", geq: "≥", ne: "≠", neq: "≠", approx: "≈", equiv: "≡", sim: "∼", propto: "∝", to: "→", rightarrow: "→", leftarrow: "←", Rightarrow: "⇒", Leftrightarrow: "⇔", in: "∈", notin: "∉",
  subset: "⊂", subseteq: "⊆", cup: "∪", cap: "∩", forall: "∀", exists: "∃", land: "∧", lor: "∨", neg: "¬", perp: "⊥", parallel: "∥", angle: "∠", degree: "°", ldots: "…", cdots: "⋯", sum: "∑", prod: "∏", int: "∫", oint: "∮",
  "{": "{", "}": "}", "%": "%", "|": "‖",
};
const NAMES = new Set(["sin", "cos", "tan", "cot", "sec", "csc", "log", "ln", "exp", "lim", "max", "min", "det", "gcd"]);
const BIG = new Set(["∑", "∏", "lim", "max", "min"]);
const MAX = 2000;

type Tok = { k: "cmd" | "open" | "close" | "sup" | "sub" | "lbr" | "rbr" | "i" | "n" | "o" | "txt"; s: string };
function tokens(src: string): Tok[] {
  const out: Tok[] = [];
  const re = /\\([A-Za-z]+|.)|([{}^_[\]])|(\d+(?:[.,٫]\d+)*|[٠-٩]+(?:[.,٫][٠-٩]+)*)|([؀-ۿ]+(?:\s+[؀-ۿ]+)*)|(\p{L}\p{M}*)|(\s+)|([\s\S])/gu;
  for (const m of src.slice(0, MAX).matchAll(re)) {
    if (m[1] !== undefined) out.push({ k: "cmd", s: m[1] });
    else if (m[2]) out.push({ k: ({ "{": "open", "}": "close", "^": "sup", _: "sub", "[": "lbr", "]": "rbr" } as const)[m[2]]!, s: m[2] });
    else if (m[3]) out.push({ k: "n", s: m[3] });
    else if (m[4]) out.push({ k: "txt", s: m[4] });
    else if (m[5]) out.push({ k: "i", s: m[5] });
    else if (m[7]) out.push({ k: "o", s: m[7] === "-" ? "−" : m[7] === "*" ? "·" : m[7] === "'" ? "′" : m[7] });
  }
  return out;
}

const row = (c: M[]): M => (c.length === 1 ? c[0] : { t: "row", c });

export function parseMath(src: string): M {
  const toks = tokens(src);
  let at = 0;
  const group = (): M => {
    const t = toks[at];
    if (!t) return row([]);
    if (t.k !== "open") return atom() ?? row([]);
    at++;
    const r = row(many("close"));
    at++;
    return r;
  };
  /** The words of a \text{…}: taken from the tokens, so the spaces between Latin words are lost there. */
  const words = (): string => {
    if (toks[at]?.k !== "open") return toks[at++]?.s ?? "";
    let s = "";
    for (at++; at < toks.length && toks[at].k !== "close"; at++) s += toks[at].s;
    at++;
    return s;
  };
  const atom = (): M | null => {
    const t = toks[at++];
    if (!t) return null;
    if (t.k === "open") {
      at--;
      return group();
    }
    if (t.k !== "cmd") return { t: t.k === "i" || t.k === "n" || t.k === "txt" ? t.k : "o", s: t.s };
    if (t.s === "frac" || t.s === "dfrac" || t.s === "tfrac") return { t: "frac", a: group(), b: group() };
    if (t.s === "sqrt") {
      let n: M | null = null;
      if (toks[at]?.k === "lbr") {
        at++;
        n = row(many("rbr"));
        at++;
      }
      return { t: "root", a: group(), n };
    }
    if (t.s === "text" || t.s === "mathrm") return { t: "txt", s: words() };
    // Brackets grow by themselves.
    if (t.s === "left" || t.s === "right") return toks[at]?.s === "." ? (at++, null) : null;
    if (NAMES.has(t.s)) return { t: "txt", s: t.s };
    if (LETTERS[t.s]) return { t: "i", s: LETTERS[t.s] };
    if (SIGNS[t.s]) return { t: "o", s: SIGNS[t.s] };
    if (/^[,;:! ]$/.test(t.s) || t.s === "quad") return { t: "txt", s: " " };
    return { t: "txt", s: `\\${t.s}` };
  };
  const many = (end: Tok["k"] | null): M[] => {
    const out: M[] = [];
    while (at < toks.length && toks[at].k !== end) {
      const t = toks[at];
      if (t.k === "close") {
        at++;
        continue;
      }
      if (t.k === "sup" || t.k === "sub") {
        at++;
        const arg = group();
        const last = out.pop() ?? row([]);
        const open = last.t === "scr" && (t.k === "sup" ? !last.sup : !last.sub);
        const s = open ? { ...last } : { t: "scr" as const, base: last, sub: null, sup: null, big: "s" in last && BIG.has(last.s) };
        if (t.k === "sup") s.sup = arg;
        else s.sub = arg;
        out.push(s);
        continue;
      }
      const a = atom();
      if (a) out.push(a);
    }
    return out;
  };
  return row(many(null));
}

const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);
const empty = (m: M) => m.t === "row" && !m.c.length;

function ml(m: M): string {
  switch (m.t) {
    case "row":
      return m.c.length ? `<mrow>${m.c.map(ml).join("")}</mrow>` : "<mi>□</mi>";
    case "i":
      return `<mi>${esc(m.s)}</mi>`;
    case "n":
      return `<mn>${esc(m.s)}</mn>`;
    case "o":
      return `<mo>${esc(m.s)}</mo>`;
    case "txt":
      return `<mtext>${esc(m.s)}</mtext>`;
    case "frac":
      return `<mfrac>${ml(m.a)}${ml(m.b)}</mfrac>`;
    case "root":
      return m.n ? `<mroot>${ml(m.a)}${ml(m.n)}</mroot>` : `<msqrt>${ml(m.a)}</msqrt>`;
    case "scr": {
      const [under, over, both] = m.big ? ["munder", "mover", "munderover"] : ["msub", "msup", "msubsup"];
      const tag = m.sub && m.sup ? both : m.sub ? under : over;
      return `<${tag}>${ml(m.base)}${m.sub ? ml(m.sub) : ""}${m.sup ? ml(m.sup) : ""}</${tag}>`;
    }
  }
}
/** The equation as MathML, always left to right. */
export const toMathML = (src: string): string => `<math xmlns="http://www.w3.org/1998/Math/MathML" dir="ltr"><mstyle displaystyle="true">${ml(parseMath(src))}</mstyle></math>`;

const SUP: Record<string, string> = { ...Object.fromEntries([..."0123456789+−=()ni"].map((c, i) => [c, [..."⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿⁱ"][i]])) };
const SUB: Record<string, string> = { ...Object.fromEntries([..."0123456789+−=()aeoxijn"].map((c, i) => [c, [..."₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎ₐₑₒₓᵢⱼₙ"][i]])) };
const small = (s: string, map: Record<string, string>, mark: string) => ([...s].every((c) => map[c]) ? [...s].map((c) => map[c]).join("") : `${mark}${[...s].length > 1 ? `(${s})` : s}`);
const wrap = (m: M, s: string) => ("s" in m || [...s].length < 2 ? s : `(${s})`);

function line(m: M): string {
  switch (m.t) {
    case "row":
      return m.c.map(line).join("");
    case "o":
      return /[=<>≤≥≠≈≡→⇒⇔∈+−×÷±]/.test(m.s) ? ` ${m.s} ` : m.s;
    case "txt":
      return m.s === " " ? " " : ` ${m.s} `;
    case "frac":
      return `${wrap(m.a, line(m.a).trim())}/${wrap(m.b, line(m.b).trim())}`;
    case "root":
      return `${m.n ? small(line(m.n).trim(), SUP, "") : ""}√${wrap(m.a, line(m.a).trim())}`;
    case "scr": {
      const tight = (x: M) => line(x).replace(/\s+/g, "");
      return `${line(m.base).trimEnd()}${m.sub && !empty(m.sub) ? small(tight(m.sub), SUB, "_") : ""}${m.sup && !empty(m.sup) ? small(tight(m.sup), SUP, "^") : ""}`;
    }
    default:
      return m.s;
  }
}
/** The equation in plain characters: (a + b)/2, x², √2. */
export const mathLine = (src: string): string => line(parseMath(src)).replace(/ {2,}/g, " ").trim();
