import { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { isAndroid } from "../platform";

type Sentinel = { release(): Promise<void>; released?: boolean };
type WakeLockApi = { request(type: "screen"): Promise<Sentinel> };

/**
 * Keeps the screen on while `active` (reading aloud, scrolling by itself, a long conversion).
 * The lock drops when the window is hidden, so it is asked for again on return. Android's
 * WebView has no Wake Lock API: there the window's keep-screen-on flag does it (WaraqPlugin.kt).
 */
export function useWakeLock(active: boolean, api: WakeLockApi | undefined = wakeLockApi()) {
  useEffect(() => {
    if (!active || !api) return;
    let lock: Sentinel | null = null;
    let done = false;
    const take = () => {
      if (done || document.visibilityState !== "visible") return;
      // The browser drops its lock while hidden; let go of the old one before asking again.
      lock?.release().catch(() => {});
      lock = null;
      api.request("screen").then(
        (l) => {
          if (done) l.release().catch(() => {});
          else lock = l;
        },
        () => {},
      );
    };
    take();
    document.addEventListener("visibilitychange", take);
    return () => {
      done = true;
      document.removeEventListener("visibilitychange", take);
      lock?.release().catch(() => {});
    };
  }, [active, api]);
}

function wakeLockApi(): WakeLockApi | undefined {
  if (typeof navigator === "undefined") return undefined;
  if (isAndroid()) return androidLock;
  return (navigator as Navigator & { wakeLock?: WakeLockApi }).wakeLock;
}

// The flag belongs to the window, so holders are counted: it clears when the last one lets go.
let holders = 0;
const androidLock: WakeLockApi = {
  async request() {
    if (holders++ === 0) await invoke("android_keep_awake", { on: true });
    let held = true;
    return {
      release: async () => {
        if (!held) return;
        held = false;
        if (--holders === 0) await invoke("android_keep_awake", { on: false });
      },
    };
  },
};
