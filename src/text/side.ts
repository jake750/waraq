// Which side a line of text starts on.

const RTL = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}]/u;
/** The direction of a text's first letter; null when it has none (empty, or digits only). */
export const letterDir = (s: string): "rtl" | "ltr" | null => {
  const c = /\p{L}/u.exec(s);
  return c ? (RTL.test(c[0]) ? "rtl" : "ltr") : null;
};
