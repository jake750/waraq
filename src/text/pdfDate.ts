// Dates as PDFs write them, read without pdf-lib (the reader uses this too).

/** A PDF date ("D:20261215093000+03'00'") as ms, reading the date and time only. */
export function pdfDate(s: string): number | undefined {
  const m = /^D?:?(\d{4})(\d\d)?(\d\d)?(\d\d)?(\d\d)?(\d\d)?/.exec(s);
  if (!m) return undefined;
  const [y, mo = "01", d = "01", h = "00", mi = "00", se = "00"] = m.slice(1);
  return Date.UTC(+y, +mo - 1, +d, +h, +mi, +se);
}
