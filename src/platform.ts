export function isAndroid(): boolean {
  return typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);
}

/** macOS desktop (the print-to-PDF engine is not available there yet). */
export function isMac(): boolean {
  return typeof navigator !== "undefined" && !isAndroid() && /Macintosh|Mac OS X/i.test(navigator.userAgent);
}

export function isDesktop(): boolean {
  return !isAndroid();
}
