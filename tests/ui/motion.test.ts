import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const SRC = join(import.meta.dirname, "..", "..", "src");
const cssFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? cssFiles(p) : p.endsWith(".css") ? [p] : [];
  });
const all = cssFiles(SRC).map((p) => readFileSync(p, "utf8")).join("\n");
const motion = readFileSync(join(SRC, "styles", "motion.css"), "utf8");

test("every animation name used in the CSS has its @keyframes", () => {
  const defined = new Set([...all.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]));
  const NOT_NAMES = new Set(["none", "both", "forwards", "infinite", "linear", "ease", "ease-out", "ease-in", "ease-in-out"]);
  const used = new Set<string>();
  for (const m of all.matchAll(/animation(?:-name)?:\s*([^;]+);/g))
    for (const part of m[1].split(","))
      for (const word of part.trim().split(/\s+/))
        if (/^[a-z][\w-]*$/.test(word) && !NOT_NAMES.has(word) && !word.startsWith("var")) used.add(word);
  const missing = [...used].filter((n) => !defined.has(n));
  expect(missing).toEqual([]);
});

test("reduced motion settles every animation and transition", () => {
  const block = motion.slice(motion.lastIndexOf("@media (prefers-reduced-motion: reduce)"));
  expect(block).toMatch(/animation-duration:\s*1ms !important/);
  expect(block).toMatch(/transition-duration:\s*1ms !important/);
  expect(block).toMatch(/animation-iteration-count:\s*1 !important/);
});

test("exits only use transform and opacity keyframes", () => {
  for (const name of ["fade-out", "sink", "pop-out", "scale-out", "sheet-out"]) {
    const body = motion.match(new RegExp(`@keyframes ${name}\\s*\\{([\\s\\S]*?)\\n\\}`))?.[1] ?? "";
    const props = [...body.matchAll(/([a-z-]+):/g)].map((m) => m[1]);
    expect(props.length).toBeGreaterThan(0);
    expect(props.every((p) => p === "opacity" || p === "transform")).toBe(true);
  }
});

test("no control characters hide in the stylesheets (a stray NUL once shipped as visible text)", () => {
  const bad = [...all].filter((c) => c.charCodeAt(0) < 32 && !"\n\r\t".includes(c));
  expect(bad).toEqual([]);
});
