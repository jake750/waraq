// Hidden notes: encrypted on the device (AES-256-GCM) with a key made from the user's password
// (PBKDF2). The password and the key are never stored, so a forgotten password cannot be recovered.

export type VaultInfo = { v: 1; salt: string; rounds: number; check: Sealed };
export type Sealed = { iv: string; data: string };
export type Vault = { key: CryptoKey };

const ROUNDS = 600_000;
const CHECK = "waraq";

const b64 = (b: Uint8Array) => {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
};
const un64 = (s: string) => {
  const bin = atob(s);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

async function keyOf(password: string, salt: Uint8Array<ArrayBuffer>, rounds: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password.normalize("NFC")), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: rounds }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

export async function seal(vault: Vault, value: unknown): Promise<Sealed> {
  // A new random IV every time: the same one twice under one key would give the text away.
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, vault.key, new TextEncoder().encode(JSON.stringify(value)));
  return { iv: b64(iv), data: b64(new Uint8Array(data)) };
}

/** Fails when the key is wrong or the text was changed. */
export async function unseal<T>(vault: Vault, s: Sealed): Promise<T> {
  const data = await crypto.subtle.decrypt({ name: "AES-GCM", iv: un64(s.iv) }, vault.key, un64(s.data));
  return JSON.parse(new TextDecoder().decode(data)) as T;
}

export async function createVault(password: string, rounds = ROUNDS): Promise<{ info: VaultInfo; vault: Vault }> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const vault = { key: await keyOf(password, salt, rounds) };
  return { vault, info: { v: 1, salt: b64(salt), rounds, check: await seal(vault, CHECK) } };
}

/** The open vault, or null when the password is wrong. */
export async function openVault(info: VaultInfo, password: string): Promise<Vault | null> {
  const vault = { key: await keyOf(password, un64(info.salt), info.rounds) };
  return (await unseal<string>(vault, info.check).catch(() => null)) === CHECK ? vault : null;
}
