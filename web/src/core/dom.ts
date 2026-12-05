// DOM helpers. Everything is escaped unless it is wrapped in raw().

/** HTML that is already safe to insert. */
export class Raw {
  constructor(readonly html: string) {}
  toString(): string {
    return this.html;
  }
}

export const raw = (html: string): Raw => new Raw(html);

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export function esc(value: unknown): string {
  return String(value).replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c);
}

type Part = Raw | string | number | boolean | null | undefined | Part[];

function render(part: Part): string {
  if (part instanceof Raw) return part.html;
  if (Array.isArray(part)) return part.map(render).join("");
  if (part === null || part === undefined || part === false || part === true) return "";
  return esc(part);
}

/** Template tag: escapes every value except raw() ones; arrays are joined; null, undefined and booleans render as nothing. */
export function html(strings: TemplateStringsArray, ...values: Part[]): Raw {
  let out = strings[0] ?? "";
  values.forEach((v, i) => {
    out += render(v) + (strings[i + 1] ?? "");
  });
  return new Raw(out);
}

export function setHtml(el: Element, content: Raw): void {
  el.innerHTML = content.html;
}

/** querySelector that fails loudly: a missing element is a bug in the template, not a state to handle. */
export function qs<T extends Element = HTMLElement>(root: ParentNode, selector: string): T {
  const el = root.querySelector<T>(selector);
  if (!el) throw new Error(`element not found: ${selector}`);
  return el;
}
