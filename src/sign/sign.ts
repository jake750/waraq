// Signs a PDF with a personal certificate (a .p12/.pfx file and its password), the way Acrobat
// does: an incremental update is appended (so the original bytes, and any earlier signatures,
// stay exactly as they were) holding an invisible signature field whose /Contents is a detached
// CMS signature over every byte of the file except that hex string itself.
// Only the parts of forge that signing uses (PKCS#12 to read the certificate, PKCS#7 to sign, the
// digests): the full "node-forge" also brings TLS, SSH and ed25519, about a third of its size.
import forge from "node-forge/lib/forge";
import "node-forge/lib/pkcs12";
import "node-forge/lib/pkcs7";
import "node-forge/lib/md.all";
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFRef, PDFString, type PDFObject } from "pdf-lib";
import { findSignatures } from "./verify";

export type SignOpts = { reason?: string; location?: string; contact?: string; date?: Date };

export type SignErrorCode = "wrong-password" | "unsupported-key" | "bad-certificate" | "protected" | "too-large";
export class SignError extends Error {
  constructor(readonly code: SignErrorCode) {
    super(code);
  }
}

const enc = new TextEncoder();
const STARS = "/" + "*".repeat(10);
const BYTE_RANGE = new RegExp(`/ByteRange\\s*\\[\\s*0\\s+${STARS.replace(/\*/g, "\\*")}\\s+${STARS.replace(/\*/g, "\\*")}\\s+${STARS.replace(/\*/g, "\\*")}\\s*\\]`);

export type Prepared = {
  /** The whole signed file, with a zero-filled /Contents. */
  bytes: Uint8Array;
  /** Offsets of the /Contents hex string's "<" and just past its ">". */
  gap: [number, number];
};

/** The bytes the signature covers: everything but the /Contents hex string. */
export function signedData(p: Prepared): Uint8Array {
  const [b, c] = p.gap;
  const out = new Uint8Array(p.bytes.length - (c - b));
  out.set(p.bytes.subarray(0, b));
  out.set(p.bytes.subarray(c), b);
  return out;
}

function serialize(obj: PDFObject): Uint8Array {
  const out = new Uint8Array(obj.sizeInBytes());
  obj.copyBytesInto(out, 0);
  return out;
}

const latin1 = (b: Uint8Array) => {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return s;
};

/** Where the last cross-reference section starts, and whether it's a stream (PDF 1.5+). */
function lastXref(bytes: Uint8Array): { at: number; stream: boolean } {
  const tail = latin1(bytes.subarray(Math.max(0, bytes.length - 2048)));
  const m = [...tail.matchAll(/startxref\s+(\d+)/g)].at(-1);
  if (!m) throw new SignError("bad-certificate");
  const at = Number(m[1]);
  return { at, stream: latin1(bytes.subarray(at, at + 4)) !== "xref" };
}

/**
 * Appends the signature field with room for `size` bytes of signature, and fills in its /ByteRange.
 * `fieldNo` numbers the field's name ("Signature 2").
 */
export async function prepareSignature(input: Uint8Array, size: number, opts: SignOpts & { name?: string } = {}): Promise<Prepared> {
  const doc = await PDFDocument.load(input, { updateMetadata: false, ignoreEncryption: true });
  if (doc.isEncrypted) throw new SignError("protected");
  const ctx = doc.context;
  // pdf-lib doesn't count the object and cross-reference streams it read: new objects start past
  // the file's own /Size, so none takes an existing number.
  const prev = lastXref(input);
  const size0 = Number(/\/Size\s+(\d+)/.exec(latin1(input.subarray(prev.at)))?.[1] ?? 0);
  ctx.largestObjectNumber = Math.max(ctx.largestObjectNumber, size0 - 1);
  const changed = new Set<PDFRef>();
  const page = doc.getPage(0);
  const date = opts.date ?? new Date();

  const text = (s: string | undefined) => (s ? PDFHexString.fromText(s) : undefined);
  const sig = ctx.obj({
    Type: "Sig",
    Filter: "Adobe.PPKLite",
    SubFilter: "adbe.pkcs7.detached",
    ByteRange: [0, PDFName.of("*".repeat(10)), PDFName.of("*".repeat(10)), PDFName.of("*".repeat(10))],
    Contents: PDFHexString.of("0".repeat(size * 2)),
    M: PDFString.fromDate(date),
  });
  for (const [k, v] of [
    ["Name", opts.name],
    ["Reason", opts.reason],
    ["Location", opts.location],
    ["ContactInfo", opts.contact],
  ] as const) {
    const s = text(v);
    if (s) sig.set(PDFName.of(k), s);
  }
  const sigRef = ctx.register(sig);
  const fieldNo = findSignatures(input).length + 1;
  const widget = ctx.obj({
    Type: "Annot",
    Subtype: "Widget",
    FT: "Sig",
    Rect: [0, 0, 0, 0],
    V: sigRef,
    T: PDFHexString.fromText(`Signature ${fieldNo}`),
    F: 132, // print + locked
    P: page.ref,
  });
  const widgetRef = ctx.register(widget);

  // The page's /Annots (an array of its own, or in the page).
  const annots = page.node.get(PDFName.of("Annots"));
  if (annots instanceof PDFRef) {
    ctx.lookup(annots, PDFArray).push(widgetRef);
    changed.add(annots);
  } else {
    if (annots instanceof PDFArray) annots.push(widgetRef);
    else page.node.set(PDFName.of("Annots"), ctx.obj([widgetRef]));
    changed.add(page.ref);
  }

  // The form: /Fields gets the new field, and /SigFlags says the file is signed (append only).
  const rootRef = ctx.trailerInfo.Root as PDFRef;
  const catalog = doc.catalog;
  let acroRef = catalog.get(PDFName.of("AcroForm"));
  let acro: PDFDict;
  if (acroRef instanceof PDFRef) {
    acro = ctx.lookup(acroRef, PDFDict);
    changed.add(acroRef);
  } else if (acroRef instanceof PDFDict) {
    acro = acroRef;
    changed.add(rootRef);
  } else {
    acro = ctx.obj({ Fields: [] });
    acroRef = ctx.register(acro);
    catalog.set(PDFName.of("AcroForm"), acroRef);
    changed.add(rootRef);
  }
  const fields = acro.get(PDFName.of("Fields"));
  if (fields instanceof PDFRef) {
    ctx.lookup(fields, PDFArray).push(widgetRef);
    changed.add(fields);
  } else if (fields instanceof PDFArray) fields.push(widgetRef);
  else acro.set(PDFName.of("Fields"), ctx.obj([widgetRef]));
  acro.set(PDFName.of("SigFlags"), PDFNumber.of(3));

  const write = [...changed, sigRef, widgetRef, ...(acroRef instanceof PDFRef && !changed.has(acroRef) ? [acroRef] : [])];
  const unique = [...new Map(write.map((r) => [r.objectNumber, r])).values()].sort((a, b) => a.objectNumber - b.objectNumber);

  const parts: Uint8Array[] = [];
  let at = input.length;
  const push = (b: Uint8Array) => {
    parts.push(b);
    at += b.length;
  };
  if (input[input.length - 1] !== 0x0a) push(enc.encode("\n"));
  const offsets = new Map<number, number>();
  for (const ref of unique) {
    offsets.set(ref.objectNumber, at);
    push(enc.encode(`${ref.objectNumber} ${ref.generationNumber} obj\n`));
    push(serialize(ctx.lookup(ref)!));
    push(enc.encode("\nendobj\n"));
  }

  const info = ctx.trailerInfo.Info as PDFRef | undefined;
  const id = ctx.trailerInfo.ID ? latin1(serialize(ctx.trailerInfo.ID)) : "";
  const xrefAt = at;
  if (!prev.stream) {
    let table = "xref\n";
    const nums = [...offsets.keys()].sort((a, b) => a - b);
    for (let i = 0; i < nums.length; ) {
      let j = i;
      while (j + 1 < nums.length && nums[j + 1] === nums[j] + 1) j++;
      table += `${nums[i]} ${j - i + 1}\n`;
      for (let k = i; k <= j; k++) table += `${String(offsets.get(nums[k])).padStart(10, "0")} ${String(unique.find((r) => r.objectNumber === nums[k])!.generationNumber).padStart(5, "0")} n\r\n`;
      i = j + 1;
    }
    const size = ctx.largestObjectNumber + 1;
    table += `trailer\n<< /Size ${size} /Root ${rootRef} ${info ? `/Info ${info} ` : ""}${id ? `/ID ${id} ` : ""}/Prev ${prev.at} >>\nstartxref\n${xrefAt}\n%%EOF\n`;
    push(enc.encode(table));
  } else {
    // A cross-reference stream, like the file's own: entries are type (1), offset (4), generation (2).
    const self = ctx.largestObjectNumber + 1;
    offsets.set(self, xrefAt);
    const nums = [...offsets.keys()].sort((a, b) => a - b);
    const data = new Uint8Array(nums.length * 7);
    const index: number[] = [];
    nums.forEach((n, i) => {
      const off = offsets.get(n)!;
      const gen = n === self ? 0 : unique.find((r) => r.objectNumber === n)!.generationNumber;
      data.set([1, (off >>> 24) & 255, (off >>> 16) & 255, (off >>> 8) & 255, off & 255, gen >> 8, gen & 255], i * 7);
      index.push(n, 1);
    });
    push(
      enc.encode(
        `${self} 0 obj\n<< /Type /XRef /Size ${self + 1} /W [1 4 2] /Index [${index.join(" ")}] /Root ${rootRef} ${info ? `/Info ${info} ` : ""}${id ? `/ID ${id} ` : ""}/Prev ${prev.at} /Length ${data.length} >>\nstream\n`,
      ),
    );
    push(data);
    push(enc.encode(`\nendstream\nendobj\nstartxref\n${xrefAt}\n%%EOF\n`));
  }

  const out = new Uint8Array(at);
  out.set(input);
  let o = input.length;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }

  // Fill in the /ByteRange around the zero-filled /Contents.
  const tail = latin1(out.subarray(input.length));
  const hole = tail.indexOf("<" + "0".repeat(size * 2) + ">");
  const br = BYTE_RANGE.exec(tail);
  if (hole < 0 || !br) throw new SignError("bad-certificate");
  const b = input.length + hole;
  const c = b + size * 2 + 2;
  const filled = `/ByteRange [0 ${b} ${c} ${out.length - c}]`.padEnd(br[0].length, " ");
  out.set(enc.encode(filled), input.length + br.index);
  return { bytes: out, gap: [b, c] };
}

/** Writes the signature (DER) into the prepared file's /Contents. */
export function embedSignature(p: Prepared, der: Uint8Array): Uint8Array {
  const [b, c] = p.gap;
  const room = (c - b - 2) / 2;
  if (der.length > room) throw new SignError("too-large");
  const hex = Array.from(der, (x) => x.toString(16).padStart(2, "0")).join("");
  p.bytes.set(enc.encode(hex), b + 1);
  return p.bytes;
}

export type Identity = { key: forge.pki.rsa.PrivateKey; cert: forge.pki.Certificate; chain: forge.pki.Certificate[]; name: string };

/** Opens a .p12/.pfx: the private key, its certificate, and any others it carries (the chain). */
export function readIdentity(p12: Uint8Array, password: string): Identity {
  let pfx: forge.pkcs12.Pkcs12Pfx;
  try {
    pfx = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(latin1(p12)), false, password);
  } catch (e) {
    const m = String((e as Error)?.message ?? e);
    throw new SignError(/password|MAC/i.test(m) ? "wrong-password" : /RSA|OID/i.test(m) ? "unsupported-key" : "bad-certificate");
  }
  const bags = (type: string) => pfx.getBags({ bagType: type })[type] ?? [];
  const key = [...bags(forge.pki.oids.pkcs8ShroudedKeyBag), ...bags(forge.pki.oids.keyBag)].map((b) => b.key).find(Boolean) as forge.pki.rsa.PrivateKey | undefined;
  const certs = bags(forge.pki.oids.certBag)
    .map((b) => b.cert)
    .filter((c): c is forge.pki.Certificate => !!c);
  if (!key) throw new SignError(certs.length ? "unsupported-key" : "bad-certificate");
  const mine = certs.find((c) => (c.publicKey as forge.pki.rsa.PublicKey).n?.equals(key.n));
  if (!mine) throw new SignError("bad-certificate");
  const cn = mine.subject.getField("CN")?.value ?? mine.subject.getField("O")?.value ?? "";
  return { key, cert: mine, chain: certs.filter((c) => c !== mine), name: forge.util.decodeUtf8(cn) };
}

/** Signs `input` as `id`. Returns the new file; the input is left as it was. */
export async function signPdf(input: Uint8Array, id: Identity, opts: SignOpts = {}): Promise<Uint8Array> {
  const date = opts.date ?? new Date();
  const der = (c: forge.pki.Certificate) => forge.asn1.toDer(forge.pki.certificateToAsn1(c)).length();
  const size = [id.cert, ...id.chain].reduce((s, c) => s + der(c), 0) + Math.ceil(id.key.n.bitLength() / 8) + 2048;
  const prepared = await prepareSignature(input, size, { ...opts, date, name: id.name });
  const p7 = forge.pkcs7.createSignedData();
  p7.content = forge.util.createBuffer(latin1(signedData(prepared)));
  p7.addCertificate(id.cert);
  for (const c of id.chain) p7.addCertificate(c);
  p7.addSigner({
    key: id.key,
    certificate: id.cert,
    digestAlgorithm: forge.pki.oids.sha256,
    authenticatedAttributes: [
      { type: forge.pki.oids.contentType, value: forge.pki.oids.data },
      { type: forge.pki.oids.messageDigest },
      { type: forge.pki.oids.signingTime, value: date as unknown as string },
    ],
  });
  p7.sign({ detached: true });
  const bin = forge.asn1.toDer(p7.toAsn1()).getBytes();
  const sig = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) sig[i] = bin.charCodeAt(i);
  return embedSignature(prepared, sig);
}
