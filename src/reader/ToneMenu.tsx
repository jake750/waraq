import { useEffect, useRef } from "react";
import { BACK_DIALOG, useBack } from "../shell/back";
import { Check, Coffee, Flame, Moon } from "lucide-react";
import { useT } from "../i18n";
import type { PageTone } from "../prefs";
import { ICON } from "../shell/icons";
import { toneColours, type NightOptions } from "./night";

type Props = {
  tone: PageTone;
  /** What the page shows now ("auto", kept from older versions, shows as day or night). */
  shown: Exclude<PageTone, "auto">;
  level: 0 | 1 | 2;
  warm: boolean;
  sepiaLevel: 0 | 1 | 2;
  /** The secret ink: null until it was found in this run of the app, then whether it is on. */
  secret: boolean | null;
  onSecret(): void;
  onSepiaLevel(l: 0 | 1 | 2): void;
  onTone(t: PageTone): void;
  onLevel(l: 0 | 1 | 2): void;
  onWarm(w: boolean): void;
  onClose(): void;
};

/** A little page in a tone's own paper and ink, so each choice shows what the book will look like. */
function Swatch({ o }: { o: NightOptions | false }) {
  const c = toneColours(o);
  return (
    <span className="tone-swatch" aria-hidden style={{ background: c.paper }}>
      {[0, 1, 2].map((i) => (
        <i key={i} style={{ background: c.ink }} />
      ))}
    </span>
  );
}

/**
 * The page-colour sheet, opened by holding the page-colour button: the three tones as little pages,
 * then the night settings (text brightness, warm tint) and the paper settings (warmth). Choosing a
 * night or paper setting also switches the page to that tone.
 */
export default function ToneMenu({ tone, shown, level, warm, sepiaLevel, secret, onSecret, onSepiaLevel, onTone, onLevel, onWarm, onClose }: Props) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const nightOpts: NightOptions = { level, warm };
  const sepiaOpts = (l: 0 | 1 | 2): NightOptions => ({ level: l, warm: false, sepia: true });
  const tones: [Exclude<PageTone, "auto">, string, NightOptions | false][] = [
    ["day", t.toneDay, false],
    ["night", t.night, nightOpts],
    ["sepia", t.sepia, sepiaOpts(sepiaLevel)],
    ["contrast", t.toneContrast, { level: 1, warm: false, sepia: true, contrast: true }],
  ];
  const levels: [0 | 1 | 2, string][] = [
    [0, t.nightDim],
    [1, t.nightNormal],
    [2, t.nightBright],
  ];
  const warmths: [0 | 1 | 2, string][] = [
    [0, t.sepiaLight],
    [1, t.sepiaMedium],
    [2, t.sepiaDeep],
  ];
  const nightish = !secret && (tone === "night" || tone === "auto");
  // A night setting picked from another tone turns night on ("auto" keeps following the app).
  const toNight = () => !nightish && onTone("night");

  // Android's back button closes the menu before anything under it.
  useBack(true, onClose, BACK_DIALOG);

  // Focus the chosen tone; Escape or a click outside closes the menu.
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  // Arrow keys move between the tones (across in a row, in reading order).
  const onItemsKey = (e: React.KeyboardEvent) => {
    const keys = ["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight"];
    if (!keys.includes(e.key)) return;
    const items = [...(ref.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (i < 0) return;
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const fwd = e.key === "ArrowDown" || e.key === (rtl ? "ArrowLeft" : "ArrowRight");
    items[(i + (fwd ? 1 : items.length - 1)) % items.length]?.focus();
    e.preventDefault();
  };

  return (
    <>
      <div className="tone-scrim" onClick={onClose} />
      <div ref={ref} className="tone-menu" role="menu" aria-label={t.pageTone} onKeyDown={onItemsKey}>
        <div className="tone-tones" data-four={secret !== null || undefined}>
          {tones.map(([v, label, o]) => (
            <button key={v} role="menuitemradio" aria-checked={!secret && shown === v} className="tone-item" onClick={() => onTone(v)}>
              <Swatch o={o} />
              <span>{label}</span>
              {!secret && shown === v && <Check size={ICON.sm} className="tone-check" aria-hidden />}
            </button>
          ))}
          {secret !== null && (
            <button role="menuitemradio" aria-checked={secret} className="tone-item" onClick={onSecret}>
              <Swatch o={{ level: 1, warm: false, sepia: true, secret: true }} />
              <span>
                <Flame size={ICON.sm} aria-hidden className="tone-secret-icon" />
                {t.secretInk}
              </span>
              {secret && <Check size={ICON.sm} className="tone-check" aria-hidden />}
            </button>
          )}
        </div>

        <section className="tone-night" data-on={nightish || undefined} aria-labelledby="tone-night-h">
          <h3 id="tone-night-h">
            <Moon size={ICON.sm} aria-hidden />
            {t.night}
          </h3>
          <span className="field-label" id="tone-level">
            {t.nightText}
          </span>
          <div className="segmented" role="group" aria-labelledby="tone-level">
            {levels.map(([v, label]) => (
              <button
                key={v}
                aria-pressed={nightish && level === v}
                onClick={() => {
                  onLevel(v);
                  toNight();
                }}
              >
                <Swatch o={{ level: v, warm }} />
                {label}
              </button>
            ))}
          </div>
          <label className="check">
            <input
              type="checkbox"
              checked={warm}
              onChange={(e) => {
                onWarm(e.target.checked);
                toNight();
              }}
            />
            <span>{t.nightWarm}</span>
          </label>
        </section>

        <section className="tone-night" data-on={(!secret && tone === "sepia") || undefined} aria-labelledby="tone-sepia-h">
          <h3 id="tone-sepia-h">
            <Coffee size={ICON.sm} aria-hidden />
            {t.sepia}
          </h3>
          <span className="field-label" id="tone-warmth">
            {t.sepiaWarmth}
          </span>
          <div className="segmented" role="group" aria-labelledby="tone-warmth">
            {warmths.map(([v, label]) => (
              <button
                key={v}
                aria-pressed={!secret && tone === "sepia" && sepiaLevel === v}
                onClick={() => {
                  onSepiaLevel(v);
                  if (secret || tone !== "sepia") onTone("sepia");
                }}
              >
                <Swatch o={sepiaOpts(v)} />
                {label}
              </button>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
