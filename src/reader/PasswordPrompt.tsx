import { useEffect, useRef, useState } from "react";
import { Eye, EyeOff, Lock } from "lucide-react";
import { useT } from "../i18n";
import { ICON } from "../shell/icons";

type Props = { name: string; wrong: boolean; tries?: number; onSubmit(pw: string): void; onCancel(): void };

/** Asks for a PDF's password. The password is only passed to pdf.js; never stored or logged. */
export default function PasswordPrompt({ name, wrong, tries = 0, onSubmit, onCancel }: Props) {
  const t = useT();
  const [pw, setPw] = useState("");
  const [show, setShow] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, [wrong, tries]);

  return (
    <>
      <div className="scrim" onClick={onCancel} />
      <form
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pw-title"
        aria-describedby="pw-sub"
        onSubmit={(e) => {
          e.preventDefault();
          if (pw) onSubmit(pw);
        }}
        onKeyDown={(e) => e.key === "Escape" && onCancel()}
      >
        <div className="dialog-icon">
          <Lock size={ICON.lg} />
        </div>
        <h2 id="pw-title">{t.passwordTitle}</h2>
        <p dir="auto" id="pw-sub">{t.passwordSub(name)}</p>
        <label className="field">
          <span>{t.passwordLabel}</span>
          <span className={`input-wrap${wrong ? " error" : ""}`}>
            <input
              ref={input}
              type={show ? "text" : "password"}
              value={pw}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              aria-invalid={wrong}
              aria-describedby={wrong ? "pw-error" : undefined}
              onChange={(e) => setPw(e.target.value)}
            />
            <button type="button" className="icon-btn" onClick={() => setShow(!show)} aria-label={show ? t.hidePassword : t.showPassword} title={show ? t.hidePassword : t.showPassword} aria-pressed={show}>
              {/* Keyed: the new eye turns in instead of swapping in place. */}
              {show ? <EyeOff key="off" size={ICON.sm} className="eye-swap" /> : <Eye key="on" size={ICON.sm} className="eye-swap" />}
            </button>
          </span>
          {wrong && (
            <span id="pw-error" className="field-error" role="alert">
              {t.errors.wrongPassword}
            </span>
          )}
        </label>
        <div className="dialog-actions">
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            {t.cancel}
          </button>
          <button type="submit" className="btn btn-primary" disabled={!pw}>
            {t.passwordOpen}
          </button>
        </div>
      </form>
    </>
  );
}
