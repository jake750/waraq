import { isAndroid } from "../platform";
import { reducedMotion } from "./motion";

/** A very short tick on Android phones for actions that change something (theme, removing). Silent elsewhere. */
export function haptic(ms = 8): void {
  if (!isAndroid()) return;
  if (reducedMotion()) return;
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* no vibration motor or not allowed */
  }
}
