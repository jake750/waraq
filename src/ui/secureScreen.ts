import { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { isAndroid } from "../platform";

/**
 * While `active` (a password-protected file is open), Android keeps the window out of screenshots,
 * screen recordings and the recent-apps preview, which the system saves to disk: a file opened with a
 * password leaves nothing on the device. Desktop has no such switch; nothing happens there.
 */
export function useSecureScreen(active: boolean, send: (on: boolean) => Promise<unknown> = androidSecure) {
  useEffect(() => {
    if (!active) return;
    send(true).catch(() => {});
    return () => void send(false).catch(() => {});
  }, [active, send]);
}

const androidSecure = (on: boolean) => (isAndroid() ? invoke("android_secure", { on }) : Promise.resolve());
