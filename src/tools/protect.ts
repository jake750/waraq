// Password protection: a copy that asks for a password to open (AES-256), and a copy of a
// protected file without its password. pdf-lib can't encrypt, so this uses its maintained fork
// (@cantoo/pdf-lib), loaded only when one of these tools runs.

import { ConvertError } from "../convert/errors";

const lib = () => import("@cantoo/pdf-lib");

/** Shortest password the tool accepts. */
export const MIN_PASSWORD = 4;

/** True when the PDF asks for a password (or has any encryption). */
export async function isProtected(bytes: Uint8Array): Promise<boolean> {
  const { PDFDocument } = await lib();
  try {
    return (await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false })).isEncrypted;
  } catch {
    throw new ConvertError("bad-input");
  }
}

/** What a file that opens freely still lets its readers do (the password lifts the limits). */
/** `lowPrint`: printing only at low resolution (150 dpi), so a clean copy can't be printed from it. */
export type Allow = { print: boolean; copy: boolean; edit: boolean; lowPrint?: boolean };

/** Letters that can't be mistaken for each other (no 0/O, 1/l/I, 5/S). */
const PW_LETTERS = "abcdefghjkmnpqrstuvwxyzACDEFGHJKLMNPQRTUVWXY2346789";

/**
 * A strong password to suggest: four groups of five letters and digits, from the system's secure
 * random source, easy to read out and type ("k7Qmx-3Rtpa-…"). `random` fills an array (tests).
 */
export function suggestPassword(random: (a: Uint32Array<ArrayBuffer>) => Uint32Array = (a) => crypto.getRandomValues(a)): string {
  const n = PW_LETTERS.length;
  const limit = Math.floor(0x100000000 / n) * n; // no bias toward the first letters
  const out: string[] = [];
  while (out.length < 20) {
    for (const v of random(new Uint32Array(24))) if (v < limit && out.length < 20) out.push(PW_LETTERS[v % n]);
  }
  return [0, 5, 10, 15].map((i) => out.slice(i, i + 5).join("")).join("-");
}

/**
 * A copy of `bytes` that opens only with `password` (AES-256); or, with `allow`, one that opens
 * without a password but limits printing, copying or changes, until `password` is given.
 * Readers that honour the limits (most do) apply them; they are not a lock on the content.
 */
export async function protectPdf(bytes: Uint8Array, password: string, allow?: Allow): Promise<Uint8Array> {
  if (password.length < MIN_PASSWORD) throw new ConvertError("bad-input", "short password");
  const { PDFDocument } = await lib();
  let doc;
  try {
    doc = await PDFDocument.load(bytes, { updateMetadata: false });
  } catch {
    throw new ConvertError(await isProtected(bytes) ? "protected" : "bad-input");
  }
  doc.encrypt(
    allow
      ? {
          userPassword: "",
          ownerPassword: password,
          permissions: {
            printing: allow.print ? (allow.lowPrint ? "lowResolution" : "highResolution") : false,
            copying: allow.copy,
            contentAccessibility: true,
            modifying: allow.edit,
            annotating: allow.edit,
            fillingForms: allow.edit,
            documentAssembly: allow.edit,
          },
        }
      : { userPassword: password, ownerPassword: password },
  );
  return doc.save();
}

/** A copy of a protected PDF that opens without a password. A wrong password fails with "wrong-password". */
export async function unlockPdf(bytes: Uint8Array, password: string): Promise<Uint8Array> {
  if (!(await isProtected(bytes))) throw new ConvertError("not-protected");
  const { PDFDocument } = await lib();
  let doc;
  try {
    doc = await PDFDocument.load(bytes, { password, updateMetadata: false });
  } catch {
    throw new ConvertError("wrong-password");
  }
  // The old cross-reference streams and the encryption dictionary stay behind as loose objects;
  // a reader that finds them may still think the copy is encrypted, so they go.
  const { PDFDict, PDFName, PDFStream } = await lib();
  for (const [ref, obj] of doc.context.enumerateIndirectObjects()) {
    const dict = obj instanceof PDFStream ? obj.dict : obj instanceof PDFDict ? obj : null;
    if (!dict) continue;
    const type = dict.get(PDFName.of("Type"));
    const filter = dict.get(PDFName.of("Filter"));
    if (type === PDFName.of("XRef") || (filter === PDFName.of("Standard") && dict.has(PDFName.of("O")) && dict.has(PDFName.of("U")))) doc.context.delete(ref);
  }
  return doc.save();
}

/**
 * A rough strength for a new password, from its length and how many kinds of characters it mixes
 * (lower, upper, digits, other; Arabic letters count as a kind of their own). Not a promise: a hint.
 */
export function passwordStrength(pw: string): "weak" | "fair" | "strong" {
  const kinds = [/[a-z]/, /[A-Z]/, /\d|[\u0660-\u0669]/, /[\u0600-\u06FF]/, /[^a-zA-Z\d\u0600-\u06FF\s]/].filter((r) => r.test(pw)).length;
  const repeats = /^(.)\1+$/.test(pw) || /^(?:0123|1234|2345|3456|4567|5678|6789|abcd|qwer|password|كلمةالسر)/i.test(pw);
  if (pw.length < 8 || repeats) return "weak";
  if (pw.length >= 14 || (pw.length >= 10 && kinds >= 3)) return "strong";
  return kinds >= 2 || pw.length >= 12 ? "fair" : "weak";
}
