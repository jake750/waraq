/** A file name split for display: the name, its extension (with the dot) and the name's direction. */
export function fileNameParts(name: string): { base: string; ext: string; rtl: boolean } {
  const m = /^(.+?)(\.[A-Za-z0-9]{1,5})$/.exec(name);
  const base = m ? m[1] : name;
  const ext = m ? m[2] : "";
  // The first strong letter decides, as the browser's dir="auto" would.
  const first = /[A-Za-zÀ-ɏ֐-ࣿיִ-﷿ﹰ-﻿]/.exec(base)?.[0] ?? "";
  return { base, ext, rtl: /[֐-ࣿיִ-﷿ﹰ-﻿]/.test(first) };
}
