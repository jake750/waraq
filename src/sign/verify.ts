// Checks the digital signatures already in a PDF: that the signed bytes are unchanged (the digest
// in the signature matches them and the signature over that digest is the certificate's), and
// whether anything was added after signing. Whose certificate it is can't be vouched for without a
// trust list, so the signer's name is shown as the certificate gives it, and self-signed ones say so.
import { content, equal, oid, parse, text, time, whole, type Node } from "./der";

export type SigStatus =
  /** Intact, and the signature covers the whole file. */
  | "valid"
  /** Intact as signed, but the file was added to afterwards (a later signature, a form fill…). */
  | "changed"
  /** The signed bytes or the signature don't match. */
  | "invalid"
  /** A signature format or algorithm this check doesn't read. */
  | "unsupported";

export type SigInfo = {
  status: SigStatus;
  signer: string;
  org?: string;
  issuer: string;
  selfSigned: boolean;
  /** When it was signed: the signature's own time, else the PDF's /M. */
  signedAt?: Date;
  reason?: string;
  location?: string;
  /** A document timestamp (RFC 3161) rather than a person's signature. */
  timestamp: boolean;
  /** The certificate wasn't valid at the signing time (expired or not yet valid). */
  certOutOfDate: boolean;
};

const OID = {
  signedData: "1.2.840.113549.1.7.2",
  messageDigest: "1.2.840.113549.1.9.4",
  signingTime: "1.2.840.113549.1.9.5",
  rsa: "1.2.840.113549.1.1.1",
  rsaPss: "1.2.840.113549.1.1.10",
  ec: "1.2.840.10045.2.1",
  cn: "2.5.4.3",
  o: "2.5.4.10",
};

const HASHES: Record<string, string> = {
  "1.3.14.3.2.26": "SHA-1",
  "2.16.840.1.101.3.4.2.1": "SHA-256",
  "2.16.840.1.101.3.4.2.2": "SHA-384",
  "2.16.840.1.101.3.4.2.3": "SHA-512",
  // Signature algorithms that name their hash.
  "1.2.840.113549.1.1.5": "SHA-1",
  "1.2.840.113549.1.1.11": "SHA-256",
  "1.2.840.113549.1.1.12": "SHA-384",
  "1.2.840.113549.1.1.13": "SHA-512",
  "1.2.840.10045.4.1": "SHA-1",
  "1.2.840.10045.4.3.2": "SHA-256",
  "1.2.840.10045.4.3.3": "SHA-384",
  "1.2.840.10045.4.3.4": "SHA-512",
};

const CURVES: Record<string, [string, number]> = {
  "1.2.840.10045.3.1.7": ["P-256", 32],
  "1.3.132.0.34": ["P-384", 48],
  "1.3.132.0.35": ["P-521", 66],
};

class Unsupported extends Error {}

const latin1 = (b: Uint8Array) => {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return s;
};

/** A PDF string (literal with escapes, or hex) as text, UTF-16BE when it has the mark. */
export function pdfText(raw: string): string {
  let bytes: number[] = [];
  if (raw.startsWith("<")) {
    const hex = raw.slice(1, -1).replace(/\s+/g, "");
    for (let i = 0; i < hex.length; i += 2) bytes.push(parseInt(hex.slice(i, i + 2).padEnd(2, "0"), 16));
  } else {
    const s = raw.slice(1, -1);
    const esc: Record<string, number> = { n: 10, r: 13, t: 9, b: 8, f: 12, "(": 40, ")": 41, "\\": 92 };
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c !== "\\") {
        bytes.push(c.charCodeAt(0) & 0xff);
        continue;
      }
      const n = s[++i];
      if (n in esc) bytes.push(esc[n]);
      else if (/[0-7]/.test(n)) {
        let o = n;
        while (o.length < 3 && /[0-7]/.test(s[i + 1] ?? "")) o += s[++i];
        bytes.push(parseInt(o, 8) & 0xff);
      } else if (n === "\r") {
        if (s[i + 1] === "\n") i++;
      } else if (n !== "\n") bytes.push(n.charCodeAt(0));
    }
  }
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    bytes = bytes.slice(2);
    let out = "";
    for (let i = 0; i + 1 < bytes.length; i += 2) out += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
    return out;
  }
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return new TextDecoder().decode(new Uint8Array(bytes.slice(3)));
  return String.fromCharCode(...bytes);
}

/** A PDF date (D:YYYYMMDDHHmmSS+HH'mm') as a Date. */
export function pdfDateOf(s: string): Date | undefined {
  const m = /^D?:?(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?([Zz+-])?(\d{2})?'?(\d{2})?/.exec(s);
  if (!m) return undefined;
  const n = (x: string | undefined, d: number) => (x ? Number(x) : d);
  const utc = Date.UTC(n(m[1], 0), n(m[2], 1) - 1, n(m[3], 1), n(m[4], 0), n(m[5], 0), n(m[6], 0));
  const sign = m[7] === "-" ? -1 : m[7] === "+" ? 1 : 0;
  return new Date(utc - sign * (n(m[8], 0) * 60 + n(m[9], 0)) * 60000);
}

type Found = { range: [number, number, number, number]; dict: string };

/** Every signature dictionary in the file: its /ByteRange and the text of the dictionary around it. */
export function findSignatures(bytes: Uint8Array): Found[] {
  const s = latin1(bytes);
  const out: Found[] = [];
  const seen = new Set<string>();
  const re = /\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/g;
  for (let m; (m = re.exec(s)); ) {
    const range = [m[1], m[2], m[3], m[4]].map(Number) as Found["range"];
    const key = range.join(" ");
    if (seen.has(key)) continue;
    seen.add(key);
    // The dictionary: from the object's start to its end, with the signature's hex left out.
    const objStart = s.lastIndexOf(" obj", m.index);
    const from = objStart >= 0 && m.index - objStart < 200_000 ? objStart : Math.max(0, m.index - 4000);
    const endObj = s.indexOf("endobj", m.index);
    const to = endObj >= 0 && endObj - m.index < 200_000 ? endObj : Math.min(s.length, m.index + 4000);
    const [, b, c] = range;
    const dict = b < to && c > from ? s.slice(from, Math.max(from, b)) + s.slice(Math.min(to, c), to) : s.slice(from, to);
    out.push({ range, dict });
  }
  return out;
}

const key = (dict: string, name: string): string | undefined => {
  const m = new RegExp(`/${name}\\s*(\\((?:\\\\.|[^\\\\)])*\\)|<[0-9A-Fa-f\\s]*>|/[^\\s/<>\\[\\]()]+)`).exec(dict);
  if (!m) return undefined;
  return m[1].startsWith("/") ? m[1].slice(1) : pdfText(m[1]);
};

type Cert = { node: Node; tbs: Node; serial: Uint8Array; issuerRaw: Uint8Array; subjectRaw: Uint8Array; issuer: Node; subject: Node; notBefore?: Date; notAfter?: Date; spki: Node };

function certOf(b: Uint8Array, node: Node): Cert {
  const tbs = node.kids[0];
  const k = tbs.kids[0]?.tag === 0xa0 ? tbs.kids.slice(1) : tbs.kids;
  const [serial, , issuer, validity, subject, spki] = k;
  if (!spki) throw new Unsupported("certificate");
  return {
    node,
    tbs,
    serial: content(b, serial),
    issuer,
    subject,
    issuerRaw: whole(b, issuer),
    subjectRaw: whole(b, subject),
    notBefore: validity.kids[0] && time(b, validity.kids[0]),
    notAfter: validity.kids[1] && time(b, validity.kids[1]),
    spki,
  };
}

/** The first value of an attribute in a Name (CN, O…). */
function nameAttr(b: Uint8Array, name: Node, want: string): string | undefined {
  for (const rdn of name.kids) for (const atv of rdn.kids) if (atv.kids[0] && oid(b, atv.kids[0]) === want && atv.kids[1]) return text(b, atv.kids[1]);
  return undefined;
}

const toBuf = (u: Uint8Array): ArrayBuffer => u.slice().buffer as ArrayBuffer;

async function digest(hash: string, data: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest(hash, toBuf(data)));
}

/** DER ECDSA (r, s) as the fixed-width r‖s WebCrypto wants. */
function rawEcdsa(b: Uint8Array, width: number): Uint8Array {
  const seq = parse(b);
  const out = new Uint8Array(width * 2);
  seq.kids.slice(0, 2).forEach((n, i) => {
    let v = content(b, n);
    while (v.length > width && v[0] === 0) v = v.subarray(1);
    if (v.length > width) throw new Unsupported("ecdsa");
    out.set(v, i * width + width - v.length);
  });
  return out;
}

/** Verifies `sig` over `data` with the certificate's key. */
async function verifyWith(b: Uint8Array, cert: Cert, sigAlg: Node, digestHash: string, sig: Uint8Array, data: Uint8Array): Promise<boolean> {
  const keyAlg = cert.spki.kids[0];
  const keyOid = oid(b, keyAlg.kids[0]);
  const algOid = oid(b, sigAlg.kids[0]);
  const spki = toBuf(whole(b, cert.spki));
  const hash = HASHES[algOid] ?? digestHash;
  if (keyOid === OID.rsa && algOid !== OID.rsaPss) {
    const key = await crypto.subtle.importKey("spki", spki, { name: "RSASSA-PKCS1-v1_5", hash }, false, ["verify"]);
    return crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, toBuf(sig), toBuf(data));
  }
  if (algOid === OID.rsaPss) {
    // RSASSA-PSS-params: [0] hash (SHA-1), [1] mask generation, [2] salt length (20).
    let pssHash = "SHA-1";
    let salt = 20;
    for (const p of sigAlg.kids[1]?.kids ?? []) {
      if (p.tag === 0xa0) pssHash = HASHES[oid(b, p.kids[0].kids[0])] ?? pssHash;
      if (p.tag === 0xa2) salt = content(b, p.kids[0]).reduce((a, x) => a * 256 + x, 0);
    }
    const key = await crypto.subtle.importKey("spki", toBuf(pssSpki(b, cert.spki)), { name: "RSA-PSS", hash: pssHash }, false, ["verify"]);
    return crypto.subtle.verify({ name: "RSA-PSS", saltLength: salt }, key, toBuf(sig), toBuf(data));
  }
  if (keyOid === OID.ec) {
    const curve = CURVES[oid(b, keyAlg.kids[1])];
    if (!curve) throw new Unsupported("curve");
    const key = await crypto.subtle.importKey("spki", spki, { name: "ECDSA", namedCurve: curve[0] }, false, ["verify"]);
    return crypto.subtle.verify({ name: "ECDSA", hash }, key, toBuf(rawEcdsa(sig, curve[1])), toBuf(data));
  }
  throw new Unsupported(keyOid);
}

/** WebCrypto reads an RSA key for PSS only from a plain rsaEncryption SPKI. */
function pssSpki(b: Uint8Array, spki: Node): Uint8Array {
  if (oid(b, spki.kids[0].kids[0]) === OID.rsa) return whole(b, spki);
  const bits = whole(b, spki.kids[1]);
  const alg = Uint8Array.of(0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00);
  const inner = new Uint8Array(alg.length + bits.length);
  inner.set(alg);
  inner.set(bits, alg.length);
  return Uint8Array.of(0x30, ...lenBytes(inner.length), ...inner);
}
const lenBytes = (n: number) => (n < 128 ? [n] : n < 256 ? [0x81, n] : n < 65536 ? [0x82, n >> 8, n & 0xff] : [0x83, n >> 16, (n >> 8) & 0xff, n & 0xff]);

type Checked = { ok: boolean; cert?: Cert; signedAt?: Date; timestamp: boolean };

/** Checks one CMS SignedData over `data` (the bytes the /ByteRange covers). */
export async function checkCms(cms: Uint8Array, data: Uint8Array, subFilter: string): Promise<Checked> {
  const top = parse(cms);
  if (oid(cms, top.kids[0]) !== OID.signedData) throw new Unsupported("not signed data");
  const sd = top.kids[1].kids[0];
  const encap = sd.kids[2];
  const eContent = encap.kids[1]?.kids[0] ? content(cms, encap.kids[1].kids[0]) : undefined;
  const certs: Cert[] = [];
  let signerInfos: Node | undefined;
  for (const k of sd.kids.slice(3)) {
    if (k.tag === 0xa0) for (const c of k.kids) if (c.tag === 0x30) certs.push(certOf(cms, c));
    if (k.tag === 0x31) signerInfos = k;
  }
  const si = signerInfos?.kids[0];
  if (!si) throw new Unsupported("no signer");
  const [, sid, digestAlg, ...rest] = si.kids;
  const signedAttrs = rest[0]?.tag === 0xa0 ? rest[0] : undefined;
  const sigAlg = signedAttrs ? rest[1] : rest[0];
  const sigValue = content(cms, signedAttrs ? rest[2] : rest[1]);
  const hash = HASHES[oid(cms, digestAlg.kids[0])];
  if (!hash) throw new Unsupported("digest");

  // What the signature is over: the PDF bytes, or (adbe.pkcs7.sha1, timestamps) the content inside.
  const timestamp = subFilter === "ETSI.RFC3161";
  let content_ = data;
  let contentOk = true;
  if (eContent) {
    content_ = eContent;
    if (timestamp) {
      // TSTInfo: version, policy, messageImprint { hash algorithm, hashed message }…
      const tst = parse(eContent);
      const imprint = tst.kids[2];
      const h = HASHES[oid(eContent, imprint.kids[0].kids[0])];
      if (!h) throw new Unsupported("imprint");
      contentOk = equal(content(eContent, imprint.kids[1]), await digest(h, data));
    } else contentOk = equal(eContent, await digest("SHA-1", data));
  }

  let signedAt: Date | undefined;
  let signed = content_;
  if (signedAttrs) {
    let md: Uint8Array | undefined;
    for (const a of signedAttrs.kids) {
      const type = oid(cms, a.kids[0]);
      const v = a.kids[1]?.kids[0];
      if (!v) continue;
      if (type === OID.messageDigest) md = content(cms, v);
      if (type === OID.signingTime) signedAt = time(cms, v);
    }
    if (!md || !equal(md, await digest(hash, content_))) contentOk = false;
    // Signed attributes are signed as a SET, not as the [0] they're stored under.
    signed = whole(cms, signedAttrs).slice();
    signed[0] = 0x31;
  }
  if (timestamp && eContent) {
    const genTime = parse(eContent).kids.find((k) => k.tag === 0x18);
    if (genTime) signedAt = time(eContent, genTime);
  }

  // The signer's certificate: by issuer and serial when given, else any that verifies.
  const sidSerial = sid.tag === 0x30 ? content(cms, sid.kids[1]) : undefined;
  const sidIssuer = sid.tag === 0x30 ? whole(cms, sid.kids[0]) : undefined;
  const named = certs.filter((c) => sidSerial && equal(c.serial, sidSerial) && (!sidIssuer || equal(c.issuerRaw, sidIssuer)));
  for (const cert of named.length ? named : certs) {
    if (await verifyWith(cms, cert, sigAlg, hash, sigValue, signed).catch((e) => (e instanceof Unsupported ? Promise.reject(e) : false)))
      return { ok: contentOk, cert, signedAt, timestamp };
  }
  return { ok: false, cert: named[0] ?? certs[0], signedAt, timestamp };
}

const hexBytes = (h: string) => {
  const clean = h.replace(/[^0-9A-Fa-f]/g, "");
  const out = new Uint8Array(clean.length >> 1);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.substr(i * 2, 2), 16);
  return out;
};

/** The signature's DER without the zero padding the placeholder leaves after it. */
function trimmed(bytes: Uint8Array): Uint8Array {
  try {
    return bytes.subarray(0, parse(bytes).end);
  } catch {
    return bytes;
  }
}

/** Checks every signature in the file, in file order (oldest first). */
export async function checkSignatures(bytes: Uint8Array): Promise<SigInfo[]> {
  const out: SigInfo[] = [];
  // Trailing line ends after the last %%EOF don't count as a change.
  let fileEnd = bytes.length;
  while (fileEnd > 0 && (bytes[fileEnd - 1] === 0x0a || bytes[fileEnd - 1] === 0x0d || bytes[fileEnd - 1] === 0x20 || bytes[fileEnd - 1] === 0)) fileEnd--;
  for (const { range, dict } of findSignatures(bytes)) {
    const [a, b, c, d] = range;
    const subFilter = key(dict, "SubFilter") ?? "";
    const base: SigInfo = {
      status: "invalid",
      signer: key(dict, "Name") ?? "",
      issuer: "",
      selfSigned: false,
      signedAt: (() => {
        const m = key(dict, "M");
        return m ? pdfDateOf(m) : undefined;
      })(),
      reason: key(dict, "Reason"),
      location: key(dict, "Location"),
      timestamp: subFilter === "ETSI.RFC3161",
      certOutOfDate: false,
    };
    // The gap must be exactly the hex string, and the ranges inside the file.
    if (a !== 0 || b <= 0 || c <= b || c + d > bytes.length || bytes[b] !== 0x3c || bytes[c - 1] !== 0x3e) {
      out.push(base);
      continue;
    }
    const data = new Uint8Array(b + d);
    data.set(bytes.subarray(0, b));
    data.set(bytes.subarray(c, c + d), b);
    const cms = trimmed(hexBytes(latin1(bytes.subarray(b + 1, c - 1))));
    try {
      if (!/^(adbe\.pkcs7\.detached|adbe\.pkcs7\.sha1|ETSI\.CAdES\.detached|ETSI\.RFC3161)$/.test(subFilter)) throw new Unsupported(subFilter);
      const r = await checkCms(cms, data, subFilter);
      const cert = r.cert;
      const signedAt = r.signedAt ?? base.signedAt;
      let endOfThis = c + d;
      while (endOfThis > 0 && [0x0a, 0x0d, 0x20, 0].includes(bytes[endOfThis - 1])) endOfThis--;
      out.push({
        ...base,
        status: !r.ok ? "invalid" : endOfThis >= fileEnd ? "valid" : "changed",
        signer: (cert && (nameAttr(cms, cert.subject, OID.cn) ?? nameAttr(cms, cert.subject, OID.o))) || base.signer,
        org: cert && nameAttr(cms, cert.subject, OID.o),
        issuer: (cert && (nameAttr(cms, cert.issuer, OID.cn) ?? nameAttr(cms, cert.issuer, OID.o))) ?? "",
        selfSigned: !!cert && equal(cert.issuerRaw, cert.subjectRaw),
        signedAt,
        timestamp: r.timestamp,
        certOutOfDate: !!(cert && signedAt && ((cert.notBefore && signedAt < cert.notBefore) || (cert.notAfter && signedAt > cert.notAfter))),
      });
    } catch (e) {
      out.push({ ...base, status: e instanceof Unsupported ? "unsupported" : "invalid" });
    }
  }
  return out;
}

/** Whether the file has any signature at all (cheap: a byte search, no checking). */
export function hasSignatures(bytes: Uint8Array): boolean {
  const word = BYTE_RANGE;
  // Looks for the "B": far rarer in a PDF than "/", so the native indexOf skips most of the file
  // (about 3× faster than stepping from slash to slash on a big book).
  for (let i = bytes.indexOf(word[1], 1); i >= 0; i = bytes.indexOf(word[1], i + 1)) {
    let k = 0;
    while (k < word.length && bytes[i - 1 + k] === word[k]) k++;
    if (k === word.length) return true;
  }
  return false;
}
const BYTE_RANGE = new TextEncoder().encode("/ByteRange");
