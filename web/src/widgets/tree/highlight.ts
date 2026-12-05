// Which boxes light up with one: everything it needs and everything that needs it (D3: shared tree internals).

/** Every id reachable from `start` by following `next`, not counting `start` itself. */
export function closure(start: string, next: (id: string) => readonly string[]): Set<string> {
  const seen = new Set<string>();
  const stack = [start];
  while (stack.length) {
    for (const id of next(stack.pop() as string)) {
      if (id !== start && !seen.has(id)) {
        seen.add(id);
        stack.push(id);
      }
    }
  }
  return seen;
}

export type Focus = { id: string; before: Set<string>; after: Set<string> };

/** Marks each box as the chosen one, something it needs, something it leads to, or faded. `focus` null clears. */
export function markBoxes(boxes: Iterable<HTMLElement>, idOf: (box: HTMLElement) => string, focus: Focus | null): void {
  for (const box of boxes) {
    const id = idOf(box);
    const chosen = focus?.id === id;
    const before = !!focus && focus.before.has(id);
    const after = !!focus && focus.after.has(id);
    box.classList.toggle("sel", chosen);
    box.classList.toggle("anc", before);
    box.classList.toggle("des", after);
    box.classList.toggle("fade", !!focus && !chosen && !before && !after);
  }
}

/** True for a line on the way into or out of the chosen box. */
export function hotEdge(focus: Focus | null, from: string, to: string): boolean {
  if (!focus) return false;
  const into = (to === focus.id || focus.before.has(to)) && focus.before.has(from);
  const out = (from === focus.id || focus.after.has(from)) && focus.after.has(to);
  return into || out;
}
