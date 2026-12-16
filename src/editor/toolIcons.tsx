import { createLucideIcon } from "lucide-react";

/**
 * Editor tool icons that lucide lacks, drawn on its 24px grid with its stroke so they sit with the
 * rest of the toolbar. WavyUnderline: the Underline icon's letter over a wave in place of its line.
 */
export const WavyUnderline = createLucideIcon("wavy-underline", [
  ["path", { d: "M7 3v6a5 5 0 0 0 10 0V3", key: "u" }],
  ["path", { d: "M3 20c1.5-1.5 3-1.5 4.5 0s3 1.5 4.5 0 3-1.5 4.5 0 3 1.5 4.5 0", key: "wave" }],
]);
