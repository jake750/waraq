/**
 * True when motion should be kept to a minimum: the system asks for it, or the user chose
 * "Reduce motion" in Settings (App sets :root[data-motion="reduce"], which motion.css also reads).
 */
export function reducedMotion(): boolean {
  if (typeof document !== "undefined" && document.documentElement.dataset.motion === "reduce") return true;
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}
