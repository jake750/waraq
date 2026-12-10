import { CODES, toError } from "../../src/convert/native";
import { dict } from "../../src/i18n";

test("native errors map by their exact code, never by a word inside OS text", () => {
  expect(toError("timeout").code).toBe("timeout");
  expect(toError("write-failed: disk full").code).toBe("write-failed");
  expect(toError("file-missing").code).toBe("bad-input");
  expect(toError("The operation was cancelled by the system").code).toBe("engine-failed");
  expect(toError(new Error("protected")).code).toBe("engine-failed");
});

test("every code the native side sends has its own message in both languages", () => {
  for (const c of ["busy", "download-failed", "hash-mismatch", "extract-failed", "not-allowed", "no-app", "permission", "installer-busy", "file-locked"]) {
    expect(toError(c).code).toBe(c);
  }
  for (const c of CODES) {
    expect(dict.en.convertErrors[c]).toBeTruthy();
    expect(dict.ar.convertErrors[c]).toBeTruthy();
  }
});
