import { toastKind } from "../../src/shell/toast";
import { dict as strings } from "../../src/i18n";

test("error strings show as errors, the rest as information, and a stated kind wins", () => {
  for (const lang of ["en", "ar"] as const) {
    const t = strings[lang];
    expect(toastKind(t.convertErrors["bad-input"], t)).toBe("error");
    expect(toastKind(t.errors.fileMissing, t)).toBe("error");
    expect(toastKind(t.recentFailed, t)).toBe("error");
    for (const msg of [t.saveFailed, t.printFailed, t.copyFailed, t.speechFailed, t.editProtected]) expect(toastKind(msg, t)).toBe("error");
    expect(toastKind(t.scannedNotice, t)).toBe("info");
    expect(toastKind(t.savedParts(3), t, "success")).toBe("success");
  }
});

test("the finished-conversion message counts files in both languages", async () => {
  const { dict } = await import("../../src/i18n");
  expect(dict.en.convertDoneElsewhere(1, 0)).toBe("Conversion finished: 1 file saved");
  expect(dict.en.convertDoneElsewhere(3, 1)).toBe("Conversion finished: 3 saved, 1 failed");
  expect(dict.ar.convertDoneElsewhere(2, 0)).toBe("انتهى التحويل: حُفظ ملفان");
  expect(dict.ar.convertDoneElsewhere(5, 0)).toBe("انتهى التحويل: حُفظ 5 ملفات");
  expect(dict.en.convertDoneElsewhere(0, 2)).toBe("The conversion failed for 2 files");
  expect(dict.ar.convertDoneElsewhere(0, 2)).toBe("فشل تحويل ملفين");
});
