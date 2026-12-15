// Palm rejection: once a pen has touched the page, fingers (a resting hand) no longer draw,
// select or move marks; they still scroll and tap the toolbar.
let penSeen = false;

/** True when this pointer should be ignored by the page. A pen marks the device as pen-driven. */
export function palmIgnores(pointerType: string): boolean {
  if (pointerType === "pen") penSeen = true;
  return pointerType === "touch" && penSeen;
}

/** For tests: forget the pen. */
export function resetPalm() {
  penSeen = false;
}
