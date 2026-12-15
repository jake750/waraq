import { bannerText } from "../../src/reader/Signatures";
import { dict } from "../../src/i18n";

const en = dict.en;
import type { SigInfo } from "../../src/sign/verify";

const sig = (status: SigInfo["status"], signer = "Sara"): SigInfo => ({ status, signer, issuer: "", selfSigned: true, timestamp: false, certOutOfDate: false });

test("the bar names one signer, counts several, and warns when anything is wrong", () => {
  expect(bannerText(en, [sig("valid")])).toBe(en.sigBannerValid("Sara"));
  // An earlier signature followed by another is fine.
  expect(bannerText(en, [sig("changed"), sig("valid")])).toBe(en.sigBannerValidMany(2));
  expect(bannerText(en, [sig("valid"), sig("changed")])).toBe(en.sigBannerChanged);
  expect(bannerText(en, [sig("valid"), sig("invalid")])).toBe(en.sigBannerInvalid);
  expect(bannerText(en, [sig("unsupported")])).toBe(en.sigBannerUnsupported);
  expect(bannerText(en, [sig("valid", "")])).toBe(en.sigBannerValid(en.sigUnknown));
});
