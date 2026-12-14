import { useEffect, useId } from "react";
import { useT } from "../i18n";

/** When the blank sheet fully covers the screen, so the tone can change under it unseen. */
export const REVEAL_COVERED_MS = 380;
/** The whole reveal; motion.css times its steps to this. */
export const REVEAL_MS = 2300;

type Props = {
  /** Where the heat starts: the page-colour button's centre, in client pixels. */
  x: number;
  y: number;
  onCovered(): void;
  onDone(): void;
};

/**
 * The secret ink coming out: a blank sheet covers the screen and the words come up on it in brown,
 * then a scorched, wavering edge spreads from the button and burns the sheet away, showing the
 * pages in their new colour underneath. Only transforms and opacity animate (motion.css).
 */
export default function SecretReveal({ x, y, onCovered, onDone }: Props) {
  const t = useT();
  const id = useId().replace(/:/g, "");
  const w = window.innerWidth;
  const h = window.innerHeight;
  // Past the farthest corner, plus the waver of the edge.
  const r = Math.hypot(Math.max(x, w - x), Math.max(y, h - y)) + 80;

  useEffect(() => {
    const a = setTimeout(onCovered, REVEAL_COVERED_MS);
    const b = setTimeout(onDone, REVEAL_MS);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
    // Runs once per reveal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const box = { x: 0, y: 0, width: w, height: h };
  return (
    <svg className="secret-reveal" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden>
      <defs>
        {/* One wavering edge for both the hole and its scorched rim, so they line up. */}
        <filter id={`${id}h`} filterUnits="userSpaceOnUse" {...box}>
          <feTurbulence type="fractalNoise" baseFrequency="0.011" numOctaves={2} seed={7} />
          <feDisplacementMap in="SourceGraphic" scale={70} />
        </filter>
        <mask id={`${id}m`} maskUnits="userSpaceOnUse" {...box}>
          <rect {...box} fill="white" />
          <g filter={`url(#${id}h)`}>
            <g transform={`translate(${x} ${y})`}>
              <circle className="secret-grow" r={r} fill="black" />
            </g>
          </g>
        </mask>
        <radialGradient id={`${id}g`}>
          <stop offset="0.8" className="secret-stop-clear" />
          <stop offset="0.9" className="secret-stop-amber" />
          <stop offset="0.965" className="secret-stop-scorch" />
          <stop offset="1" className="secret-stop-clear" />
        </radialGradient>
      </defs>
      <g mask={`url(#${id}m)`}>
        <rect className="secret-sheet" {...box} />
        <g className="secret-words">
          <text x={w / 2} y={h / 2} textAnchor="middle" className="secret-title">
            {t.secretInk}
          </text>
          <text x={w / 2} y={h / 2 + 34} textAnchor="middle" className="secret-note">
            {t.secretInkNote}
          </text>
        </g>
      </g>
      {/* The circles sit at the origin of a group moved to the button, so they grow from there
          (a fill-box origin on a circle scaled to nothing fell back to the screen's corner). */}
      <g filter={`url(#${id}h)`}>
        <g transform={`translate(${x} ${y})`}>
          <circle className="secret-grow secret-rim" r={r} fill={`url(#${id}g)`} />
        </g>
      </g>
    </svg>
  );
}
