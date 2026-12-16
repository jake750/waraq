// Ctrl+V of copied file paths (Explorer's "Copy as path", Finder's ⌥⌘C): the files they name.

/** The absolute paths in pasted text, one a line, without the quotes Explorer adds; others are ignored. */
export function pastedPaths(text: string, max = 20): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim().replace(/^"(.*)"$/, "$1").replace(/^file:\/\/(?=\/)/, ""))
    .map((l) => {
      try {
        return /%[0-9a-f]{2}/i.test(l) && l.startsWith("/") ? decodeURIComponent(l) : l;
      } catch {
        return l;
      }
    })
    .filter((l) => /^(?:[a-z]:[\\/]|\\\\[^\\]+\\|\/)[^\0<>|]*[^\\/]$/i.test(l) && /\.[a-z0-9]{1,5}$/i.test(l))
    .slice(0, max);
}
