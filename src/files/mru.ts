/** `item` moved to the front of a most-recently-used list, without repeats, at most `max` long. */
export function pushRecent<T>(list: readonly T[], item: T, max: number): T[] {
  return [item, ...list.filter((x) => x !== item)].slice(0, max);
}
