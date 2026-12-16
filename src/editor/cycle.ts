/**
 * Tab in the editor: the next mark (or the previous with Shift) among those on the page, wrapping
 * around; with nothing chosen yet, the first (or the last).
 */
export function cycleMark(ids: string[], current: string | null, dir: 1 | -1): string | null {
  if (!ids.length) return null;
  const i = current ? ids.indexOf(current) : -1;
  if (i < 0) return dir > 0 ? ids[0] : ids[ids.length - 1];
  return ids[(i + dir + ids.length) % ids.length];
}
