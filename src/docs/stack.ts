/**
 * Where cards beside the text go: each level with the words it is about, none over another. The one
 * being worked on keeps its place and the rest make room, above it and below.
 */
export function stackCards(items: { y: number; h: number }[], active = -1, gap = 8): number[] {
  const tops = items.map((i) => i.y);
  const down = (from: number) => {
    for (let i = from; i < items.length; i++) tops[i] = Math.max(items[i].y, i ? tops[i - 1] + items[i - 1].h + gap : 0);
  };
  if (active < 0) {
    down(0);
    return tops;
  }
  for (let i = active - 1; i >= 0; i--) tops[i] = Math.min(items[i].y, tops[i + 1] - gap - items[i].h);
  down(active + 1);
  // No room above: they all start from the top instead.
  if (tops[0] < 0) {
    tops[0] = 0;
    for (let i = 1; i < items.length; i++) tops[i] = Math.max(i > active ? tops[i] : items[i].y, tops[i - 1] + items[i - 1].h + gap);
  }
  return tops;
}
