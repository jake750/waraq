import { ShieldAlert, ShieldCheck, ShieldQuestion, ShieldX, X } from "lucide-react";
import { useT, type Strings } from "../i18n";
import { ICON } from "../shell/icons";
import type { SigInfo, SigStatus } from "../sign/verify";

const ICONS: Record<SigStatus, typeof ShieldCheck> = { valid: ShieldCheck, changed: ShieldAlert, invalid: ShieldX, unsupported: ShieldQuestion };

/** The bar's sentence for these signatures. Only the newest one counts as "changed" by others. */
export function bannerText(t: Strings, sigs: SigInfo[]): string {
  // An earlier signature is "changed" when a later one was added: that alone is not a warning.
  const last = sigs.at(-1)!;
  const earlierOk = sigs.slice(0, -1).every((s) => s.status === "valid" || s.status === "changed");
  if (sigs.some((s) => s.status === "invalid")) return t.sigBannerInvalid;
  if (last.status === "changed") return t.sigBannerChanged;
  if (last.status === "unsupported" || !earlierOk) return t.sigBannerUnsupported;
  return sigs.length === 1 ? t.sigBannerValid(last.signer || t.sigUnknown) : t.sigBannerValidMany(sigs.length);
}

/** The bar under the reader's header, like Acrobat's: signed, and whether that still holds. */
export function SignatureBar({ sigs, onDetails, onClose }: { sigs: SigInfo[]; onDetails(): void; onClose(): void }) {
  const t = useT();
  const last = sigs.at(-1)!;
  const tone = sigs.some((s) => s.status === "invalid") ? "invalid" : last.status === "valid" || last.status === "changed" ? last.status : "unsupported";
  const Icon = ICONS[tone];
  return (
    <div className={`sig-bar sig-${tone}`} role="status">
      <Icon size={ICON.sm} aria-hidden />
      <span className="sig-bar-text" dir="auto">
        {bannerText(t, sigs)}
      </span>
      <button type="button" className="btn btn-ghost btn-sm" onClick={onDetails}>
        {t.sigDetails}
      </button>
      <button type="button" className="icon-btn" onClick={onClose} aria-label={t.close} title={t.close}>
        <X size={ICON.sm} />
      </button>
    </div>
  );
}

const statusText = (t: Strings, s: SigStatus) => ({ valid: t.sigValid, changed: t.sigChanged, invalid: t.sigInvalid, unsupported: t.sigUnsupported })[s];

/** Every signature with what was checked, for the Info panel. */
export function SignatureList({ sigs }: { sigs: SigInfo[] }) {
  const t = useT();
  const fmt = new Intl.DateTimeFormat(t.locale, { dateStyle: "medium", timeStyle: "short" });
  return (
    <section className="doc-files sig-list">
      <h3>{t.infoSignatures}</h3>
      <ul>
        {sigs.map((s, i) => {
          const Icon = ICONS[s.status];
          return (
            <li key={i} className={`sig-item sig-${s.status}`}>
              <Icon size={ICON.md} aria-hidden />
              <div>
                <p className="sig-who" dir="auto">
                  {s.timestamp ? t.sigTimestamp : s.signer || t.sigUnknown}
                  {s.org && s.org !== s.signer && <span className="sig-org"> · {s.org}</span>}
                </p>
                <p className="sig-status">{statusText(t, s.status)}</p>
                {s.signedAt && <p>{t.sigSignedAt(fmt.format(s.signedAt))}</p>}
                {s.reason && <p dir="auto">{t.sigReason(s.reason)}</p>}
                {s.location && <p dir="auto">{t.sigLocation(s.location)}</p>}
                {s.status !== "unsupported" && s.status !== "invalid" && (s.selfSigned ? <p>{t.sigSelfSigned}</p> : s.issuer && <p dir="auto">{t.sigIssuer(s.issuer)}</p>)}
                {s.certOutOfDate && <p className="sig-warn">{t.sigCertOutOfDate}</p>}
              </div>
            </li>
          );
        })}
      </ul>
      <p className="settings-hint">{t.sigNote}</p>
    </section>
  );
}
