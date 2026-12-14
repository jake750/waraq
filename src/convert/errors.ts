export type ConvertErrorCode =
  | "bad-input" // the file is corrupt or isn't what its extension says
  | "unsupported" // no route for this pair on this platform
  | "engine-failed" // LibreOffice / the print engine reported a failure
  | "timeout"
  | "cancelled"
  | "office-missing" // LibreOffice needed but not installed
  | "write-failed"
  | "protected" // a password-protected PDF
  | "too-large" // bigger than the app can safely load (a huge file, or a zip that unpacks to gigabytes)
  | "busy" // a LibreOffice download is already running
  | "download-failed" // the LibreOffice download broke off
  | "hash-mismatch" // the downloaded LibreOffice isn't the pinned file
  | "extract-failed" // the LibreOffice installer couldn't be unpacked
  | "not-allowed" // the OS was asked to open something that isn't a document
  | "no-app" // Android: no app can open or share this file
  | "permission" // Android: installing updates needs the "install unknown apps" permission
  | "installer-busy" // Windows Installer is busy with another installation (msiexec 1618)
  | "file-locked" // another program (often Word) holds the file open
  | "wrong-password" // the password given for a protected PDF is not its password
  | "not-protected"; // asked to remove a password from a PDF that has none

export class ConvertError extends Error {
  constructor(
    public code: ConvertErrorCode,
    detail?: string,
  ) {
    super(detail ? `${code}: ${detail}` : code);
    this.name = "ConvertError";
  }
}

export const asConvertError = (e: unknown, fallback: ConvertErrorCode = "engine-failed"): ConvertError =>
  e instanceof ConvertError
    ? e
    : (e as { code?: unknown })?.code === "too-large" // a PdfError from reading the file
      ? new ConvertError("too-large")
      : new ConvertError(fallback, String((e as Error)?.message ?? e));
