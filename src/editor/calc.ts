// Form calculations without running the file's JavaScript. Waraq never runs code from a PDF, but
// most calculated fields use one of two standard forms that can be read as data:
//   AFSimple_Calculate("SUM", new Array("price", "tax"))  — sum, average, product, min or max
//   /** BVCALC price * qty + tax EVCALC **/               — Acrobat's "simplified field notation"
// and AFNumber_Format(2, 0, 0, 0, "$", true) for how the result is written. Anything else
// (custom scripts) is left alone: the field keeps the value stored in the file.

import type { FieldValue } from "./forms";

export type CalcOp = "SUM" | "AVG" | "PRD" | "MIN" | "MAX";
export type Calc = { op: CalcOp; fields: string[] } | { expr: string };
/** How a number is written: decimals, separator style (0 "1,234.5", 1 "1234.5", 2 "1.234,5", 3 "1234,5"), currency. */
export type NumberFormat = { decimals: number; sep: 0 | 1 | 2 | 3; currency: string; prepend: boolean };

const OPS: CalcOp[] = ["SUM", "AVG", "PRD", "MIN", "MAX"];

/** The JavaScript string literals in `s` ("a", 'b'), unescaped. */
function strings(s: string): string[] {
  const out: string[] = [];
  const re = /"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'/g;
  for (let m = re.exec(s); m; m = re.exec(s)) out.push((m[1] ?? m[2]).replace(/\\(.)/g, "$1"));
  return out;
}

/** A field's calculate script as a calculation, or null when it isn't one of the standard forms. */
export function parseCalc(js: string): Calc | null {
  const sfn = /\/\*\*\s*BVCALC([\s\S]*?)EVCALC\s*\*\*\//.exec(js);
  if (sfn) {
    const expr = sfn[1].trim();
    return expr ? { expr } : null;
  }
  const m = /AFSimple_Calculate\s*\(\s*(["'])(\w+)\1\s*,([\s\S]*)\)/.exec(js);
  if (!m) return null;
  const op = m[2].toUpperCase() as CalcOp;
  if (!OPS.includes(op)) return null;
  let names = strings(m[3]);
  // A single string may list several fields: "a, b, c".
  if (names.length === 1 && names[0].includes(",")) names = names[0].split(",");
  names = names.map((n) => n.trim()).filter(Boolean);
  return names.length ? { op, fields: names } : null;
}

/** A field's format script as a number format, or null. */
export function parseFormat(js: string): NumberFormat | null {
  const m = /AFNumber_Format\s*\(\s*(\d+)\s*,\s*(\d)\s*,\s*\d\s*,\s*\d\s*,\s*(["'])((?:[^"'\\]|\\.)*)\3\s*,\s*(true|false)\s*\)/.exec(js);
  if (!m) return null;
  return { decimals: Math.min(10, Number(m[1])), sep: Math.min(3, Number(m[2])) as NumberFormat["sep"], currency: m[4].replace(/\\(.)/g, "$1"), prepend: m[5] === "true" };
}

const ARABIC_DIGITS = /[٠-٩۰-۹]/g;
/** A field's value as a number: empty or unreadable is 0, as Acrobat counts it. Arabic digits and separators are read too. */
export function toNumber(v: FieldValue | undefined): number {
  if (typeof v !== "string") return 0;
  let s = v.replace(ARABIC_DIGITS, (d) => String(d.charCodeAt(0) & 0xf)).replace(/[٬\s]/g, "").replace(/٫/g, ".");
  // "1.234,5" (comma decimals): only when the comma comes last and there are no other commas.
  if (/^\D*-?[\d.]*,\d+\D*$/.test(s) && (s.match(/,/g) ?? []).length === 1) s = s.replace(/\./g, "").replace(",", ".");
  s = s.replace(/,/g, "");
  const m = /-?\d*\.?\d+(?:e-?\d+)?/i.exec(s);
  if (!m) return 0;
  const n = Number(m[0]);
  return Number.isFinite(n) ? n * (/^\s*\(.*\)\s*$/.test(v) && n > 0 ? -1 : 1) : 0;
}

/** `n` written the way `f` says (or plainly, without float noise, when there is no format). */
export function formatNumber(n: number, f?: NumberFormat | null): string {
  if (!f) return String(Number(n.toFixed(10)));
  const fixed = Math.abs(n).toFixed(f.decimals);
  const [int, dec] = fixed.split(".");
  const group = f.sep === 0 ? "," : f.sep === 2 ? "." : "";
  const point = f.sep >= 2 ? "," : ".";
  const grouped = group ? int.replace(/\B(?=(\d{3})+(?!\d))/g, group) : int;
  const body = dec ? `${grouped}${point}${dec}` : grouped;
  const signed = n < 0 && Number(fixed) !== 0 ? `-${body}` : body;
  return f.currency ? (f.prepend ? `${f.currency}${signed}` : `${signed}${f.currency}`) : signed;
}

/**
 * Evaluates a simplified-field-notation expression: numbers, field names, + - * / and brackets.
 * A name with spaces or symbols escapes them with a backslash ("Unit\ Price"). Null when the
 * expression can't be read; dividing by zero gives 0, like an empty result in Acrobat.
 */
export function evalExpr(expr: string, value: (name: string) => number): number | null {
  const tokens: (string | number)[] = [];
  let i = 0;
  while (i < expr.length) {
    const c = expr[i];
    if (/\s/.test(c)) i++;
    else if ("+-*/()".includes(c)) tokens.push(expr[i++]);
    else if (/[\d.]/.test(c)) {
      const m = /^\d*\.?\d+/.exec(expr.slice(i));
      if (!m) return null;
      tokens.push(Number(m[0]));
      i += m[0].length;
    } else {
      let name = "";
      while (i < expr.length && !/\s/.test(expr[i]) && !"+-*/()".includes(expr[i])) {
        if (expr[i] === "\\" && i + 1 < expr.length) i++;
        name += expr[i++];
      }
      if (!name) return null;
      tokens.push(`#${name}`);
    }
  }
  let k = 0;
  const peek = () => tokens[k];
  const atom = (): number | null => {
    const t = tokens[k++];
    if (typeof t === "number") return t;
    if (t === "-") {
      const v = atom();
      return v === null ? null : -v;
    }
    if (t === "+") return atom();
    if (t === "(") {
      const v = sum();
      return tokens[k++] === ")" ? v : null;
    }
    if (typeof t === "string" && t.startsWith("#")) return value(t.slice(1));
    return null;
  };
  const product = (): number | null => {
    let v = atom();
    while (v !== null && (peek() === "*" || peek() === "/")) {
      const op = tokens[k++];
      const r = atom();
      if (r === null) return null;
      v = op === "*" ? v * r : r === 0 ? 0 : v / r;
    }
    return v;
  };
  const sum = (): number | null => {
    let v = product();
    while (v !== null && (peek() === "+" || peek() === "-")) {
      const op = tokens[k++];
      const r = product();
      if (r === null) return null;
      v = op === "+" ? v + r : v - r;
    }
    return v;
  };
  const out = sum();
  return out !== null && k === tokens.length && Number.isFinite(out) ? out : null;
}

export type CalcField = { name: string; value: FieldValue; calc?: Calc; format?: NumberFormat };

/**
 * The values of the calculated fields for the current `values` (missing ones fall back to the
 * value stored in the file). Fields named in a list count every field under them too ("total"
 * counts "total.0", "total.1"). Runs again while results feed other results, a few rounds at most.
 */
export function runCalcs(fields: CalcField[], values: Record<string, FieldValue>): Record<string, string> {
  const calcs = fields.filter((f) => f.calc);
  if (!calcs.length) return {};
  const now: Record<string, FieldValue> = {};
  for (const f of fields) now[f.name] = f.name in values ? values[f.name] : f.value;
  const under = (name: string) => fields.filter((f) => f.name === name || f.name.startsWith(`${name}.`)).map((f) => toNumber(now[f.name]));
  const before = { ...now };
  for (let round = 0; round < 5; round++) {
    let changed = false;
    for (const f of calcs) {
      const c = f.calc!;
      let n: number | null;
      if ("expr" in c) n = evalExpr(c.expr, (name) => under(name).reduce((a, b) => a + b, 0));
      else {
        const nums = c.fields.flatMap(under);
        if (!nums.length) n = 0;
        else if (c.op === "SUM") n = nums.reduce((a, b) => a + b, 0);
        else if (c.op === "AVG") n = nums.reduce((a, b) => a + b, 0) / nums.length;
        else if (c.op === "PRD") n = nums.reduce((a, b) => a * b, 1);
        else if (c.op === "MIN") n = Math.min(...nums);
        else n = Math.max(...nums);
      }
      if (n === null) continue;
      const s = formatNumber(n, f.format);
      if (now[f.name] !== s) {
        now[f.name] = s;
        changed = true;
      }
    }
    if (!changed) break;
  }
  const out: Record<string, string> = {};
  for (const f of calcs) if (now[f.name] !== before[f.name]) out[f.name] = now[f.name] as string;
  return out;
}
