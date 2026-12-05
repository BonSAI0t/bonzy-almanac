// Language picker: a button showing the current flag and name, opening a listbox of all 28.
import { html, qs, type Raw } from "../core/dom";
import { LANGS, type Lang } from "../core/langs";

const flag = (lang: Lang): Raw => html`<img src="flags/${lang.code}.png" alt="" width="24" height="18">`;

export function langPickerHtml(current: Lang, label: string): Raw {
  return html`<div class="langpick" data-langpick>
    <button type="button" class="langbtn" aria-haspopup="listbox" aria-expanded="false" aria-label="${label}">
      ${flag(current)}<span class="langname">${current.name}</span><span class="caret" aria-hidden="true">▾</span>
    </button>
    <ul class="langlist" role="listbox" aria-label="${label}" hidden>
      ${LANGS.map(
        (l) =>
          html`<li role="option" tabindex="-1" data-lang="${l.code}" aria-selected="${String(l.code === current.code)}" lang="${l.html}">
            ${flag(l)}<span>${l.name}</span>
          </li>`,
      )}
    </ul>
  </div>`;
}

/** Wires a picker rendered by langPickerHtml. Returns a function that removes the listeners. */
export function bindLangPicker(root: ParentNode, onPick: (code: string) => void): () => void {
  const pick = qs(root, "[data-langpick]");
  const button = qs<HTMLButtonElement>(pick, ".langbtn");
  const list = qs<HTMLUListElement>(pick, ".langlist");
  const options = (): HTMLElement[] => [...list.querySelectorAll<HTMLElement>("[data-lang]")];

  const open = (show: boolean): void => {
    list.hidden = !show;
    button.setAttribute("aria-expanded", String(show));
    if (!show) return;
    // Keep the list on screen when the button sits near the left edge.
    list.classList.remove("from-left");
    if (list.getBoundingClientRect().left < 8) list.classList.add("from-left");
    (list.querySelector<HTMLElement>('[aria-selected="true"]') ?? options()[0])?.focus();
  };

  const onButton = (event: Event): void => {
    event.stopPropagation();
    open(list.hidden);
  };
  const onListClick = (event: Event): void => {
    const option = (event.target as Element).closest<HTMLElement>("[data-lang]");
    if (!option?.dataset.lang) return;
    open(false);
    button.focus();
    onPick(option.dataset.lang);
  };
  const onListKey = (event: KeyboardEvent): void => {
    const items = options();
    const at = items.indexOf(document.activeElement as HTMLElement);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const next = event.key === "ArrowDown" ? Math.min(items.length - 1, at + 1) : Math.max(0, at - 1);
      items[next]?.focus();
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      items[event.key === "Home" ? 0 : items.length - 1]?.focus();
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      (document.activeElement as HTMLElement | null)?.click();
    } else if (event.key === "Escape") {
      open(false);
      button.focus();
    } else if (event.key === "Tab") {
      open(false);
    }
  };
  const onOutside = (event: Event): void => {
    if (!list.hidden && !pick.contains(event.target as Node)) open(false);
  };

  button.addEventListener("click", onButton);
  list.addEventListener("click", onListClick);
  list.addEventListener("keydown", onListKey);
  document.addEventListener("click", onOutside);
  return () => {
    button.removeEventListener("click", onButton);
    list.removeEventListener("click", onListClick);
    list.removeEventListener("keydown", onListKey);
    document.removeEventListener("click", onOutside);
  };
}
