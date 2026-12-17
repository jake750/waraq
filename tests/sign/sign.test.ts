import forge from "node-forge";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { prepareSignature, readIdentity, signPdf, SignError } from "../../src/sign/sign";
import { checkSignatures, hasSignatures, pdfText } from "../../src/sign/verify";
import { openPdf } from "../../src/pdf/openPdf";
import { fx } from "../helpers";

/** A throwaway self-signed certificate, made per run (no keys live in the repo). */
function makeP12(password: string, cn = "سارة أحمد"): Uint8Array {
  const keys = forge.pki.rsa.generateKeyPair({ bits: 2048 });
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = "01";
  cert.validity.notBefore = new Date("2026-01-01T00:00:00Z");
  cert.validity.notAfter = new Date("2036-01-01T00:00:00Z");
  const attrs = [
    { shortName: "CN", value: cn, valueTagClass: forge.asn1.Type.UTF8 as never },
    { shortName: "O", value: "Waraq Tests" },
  ];
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.sign(keys.privateKey, forge.md.sha256.create());
  const der = forge.asn1.toDer(forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], password, { algorithm: "aes256" })).getBytes();
  return Uint8Array.from(der, (c) => c.charCodeAt(0));
}

async function samplePdf(objectStreams: boolean): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  doc.addPage([300, 300]).drawText("Contract", { x: 40, y: 200, font, size: 18 });
  doc.addPage([300, 300]);
  return doc.save({ useObjectStreams: objectStreams });
}

const p12 = makeP12("secret-pass");
const id = readIdentity(p12, "secret-pass");

test("reads the certificate's name, and refuses a wrong password", () => {
  expect(id.name).toBe("سارة أحمد");
  expect(() => readIdentity(p12, "nope")).toThrow(SignError);
  try {
    readIdentity(p12, "nope");
  } catch (e) {
    expect((e as SignError).code).toBe("wrong-password");
  }
});

test.each([false, true])("a signed file checks as valid and opens (object streams: %s)", async (streams) => {
  const input = await samplePdf(streams);
  const before = input.slice();
  const out = await signPdf(input, id, { reason: "موافقة على العقد", location: "Riyadh", date: new Date("2026-12-01T10:00:00Z") });
  expect(input).toEqual(before);
  // An incremental update: the original bytes are untouched at the start.
  expect(out.subarray(0, input.length)).toEqual(input);
  const [sig, ...rest] = await checkSignatures(out);
  expect(rest).toHaveLength(0);
  expect(sig).toMatchObject({ status: "valid", signer: "سارة أحمد", org: "Waraq Tests", selfSigned: true, reason: "موافقة على العقد", location: "Riyadh", timestamp: false, certOutOfDate: false });
  expect(sig.signedAt?.toISOString()).toBe("2026-12-01T10:00:00.000Z");
  const doc = await openPdf(out);
  expect(doc.numPages).toBe(2);
  const annots = await (await doc.getPage(1)).getAnnotations();
  expect(annots.some((a) => a.fieldType === "Sig")).toBe(true);
});

test("a changed byte makes it invalid; adding after signing marks it changed", async () => {
  const out = await signPdf(await samplePdf(false), id);
  const bad = out.slice();
  bad[12] ^= 1;
  expect((await checkSignatures(bad))[0].status).toBe("invalid");

  const twice = await signPdf(out, id, { reason: "second" });
  const [first, second] = await checkSignatures(twice);
  expect(first.status).toBe("changed");
  expect(second.status).toBe("valid");
  expect(second.reason).toBe("second");
});

test("unsigned files have no signatures; protected files can't be signed", async () => {
  expect(hasSignatures(await samplePdf(false))).toBe(false);
  expect(await checkSignatures(fx("arabic-book.pdf"))).toEqual([]);
  await expect(prepareSignature(fx("password.pdf"), 100)).rejects.toMatchObject({ code: "protected" });
});

test("PDF strings decode escapes, octal and UTF-16", () => {
  expect(pdfText("(a\\(b\\)\\101)")).toBe("a(b)A");
  expect(pdfText("<FEFF0633>")).toBe("س");
});

test.each([
  ["signed-ec.pdf", "Test Signer EC"],
  ["signed-pss.pdf", "Test Signer PSS"],
])("signatures made by OpenSSL check as valid (%s)", async (file, signer) => {
  const bytes = fx(file);
  const [sig] = await checkSignatures(bytes);
  expect(sig).toMatchObject({ status: "valid", signer, org: "Waraq Fixtures", selfSigned: true, reason: "fixture" });
  const bad = bytes.slice();
  bad[bad.length - 30] ^= 1;
  expect((await checkSignatures(bad))[0].status).toBe("invalid");
});

test("hasSignatures finds /ByteRange anywhere, and only the whole word", () => {
  const enc = (s: string) => new TextEncoder().encode(s);
  expect(hasSignatures(enc("/ByteRange [0 1 2 3]"))).toBe(true);
  expect(hasSignatures(enc("<< /Type /Sig /ByteRange"))).toBe(true);
  expect(hasSignatures(enc("ByteRange /ByteRang /Byte Range B"))).toBe(false);
  expect(hasSignatures(enc("B"))).toBe(false);
  expect(hasSignatures(fx("signed-ec.pdf"))).toBe(true);
});
