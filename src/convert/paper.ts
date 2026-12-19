// The paper sizes a page can have.

/** Paper sizes in mm, upright. */
export const PAPER_MM = {
  A4: [210, 297],
  A3: [297, 420],
  A5: [148, 210],
  B4: [250, 353],
  B5: [176, 250],
  Letter: [215.9, 279.4],
  Legal: [215.9, 355.6],
  Tabloid: [279.4, 431.8],
  Statement: [139.7, 215.9],
  Executive: [184.15, 266.7],
  Folio: [215.9, 330.2],
} satisfies Record<string, [number, number]>;
export type PaperName = keyof typeof PAPER_MM;
export const PAPERS = Object.keys(PAPER_MM) as PaperName[];
/** The paper as `@page` takes it: CSS has names for some sizes only. */
export const cssPaper = (s: PaperName, landscape: boolean) =>
  ["A4", "A5", "Letter", "Legal"].includes(s) ? `${s} ${landscape ? "landscape" : "portrait"}` : (landscape ? [...PAPER_MM[s]].reverse() : PAPER_MM[s]).map((v) => `${v}mm`).join(" ");
