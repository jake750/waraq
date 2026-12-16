/** A small last-in-first-out history with a cap (the signature pad keeps the canvas before each stroke). */
export class UndoStack<T> {
  private items: T[] = [];
  constructor(private max = 20) {}
  push(v: T) {
    this.items.push(v);
    if (this.items.length > this.max) this.items.shift();
  }
  pop(): T | undefined {
    return this.items.pop();
  }
  clear() {
    this.items = [];
  }
  get size() {
    return this.items.length;
  }
}
