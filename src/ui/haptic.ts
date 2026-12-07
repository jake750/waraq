import { isAndroid } from "../platform";

/** A very short tick on Android phones for actions that change something (theme, removing). Silent elsewhere. */
export function haptic(ms = 8): void {
  if (!isAndroid()) return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* no vibration motor or not allowed */
  }
}
