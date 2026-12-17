import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

const read = (p: string) => JSON.parse(readFileSync(join(import.meta.dirname, "..", "src-tauri", p), "utf8"));

test("the app's CSP leaves no room for plugins, other base URLs, forms or frames", () => {
  const csp: string = read("tauri.conf.json").app.security.csp;
  const dirs = new Map(csp.split(";").map((d) => d.trim().split(/\s+/)).map(([k, ...v]) => [k!, v]));
  expect(dirs.get("object-src")).toEqual(["'none'"]);
  expect(dirs.get("base-uri")).toEqual(["'self'"]);
  expect(dirs.get("form-action")).toEqual(["'none'"]);
  expect(dirs.get("frame-src")).toEqual(["'none'"]);
  // Scripts only from the app itself: no inline code, no eval.
  expect(dirs.get("script-src")).toEqual(["'self'", "'wasm-unsafe-eval'"]);
});

test("the webview may open only web and mail links, and never write files", () => {
  const caps = read("capabilities/default.json");
  const opener = caps.permissions.find((p: unknown) => typeof p === "object" && (p as { identifier: string }).identifier === "opener:allow-open-url");
  for (const { url } of opener.allow as { url: string }[]) expect(url).toMatch(/^(https?:\/\/|mailto:)/);
  const names = caps.permissions.map((p: unknown) => (typeof p === "string" ? p : (p as { identifier: string }).identifier));
  expect(names.filter((n: string) => /^fs:.*(write|remove|rename|mkdir|create|default)/.test(n))).toEqual([]);
});

test("only Android reads files through the webview's fs plugin", () => {
  const ids = (caps: { permissions: unknown[] }) => caps.permissions.map((p) => (typeof p === "string" ? p : (p as { identifier: string }).identifier));
  expect(ids(read("capabilities/default.json")).filter((n: string) => n.startsWith("fs:"))).toEqual([]);
  const android = read("capabilities/android.json");
  expect(android.platforms).toEqual(["android"]);
  expect(ids(android)).toEqual(["fs:allow-read-file"]);
});
