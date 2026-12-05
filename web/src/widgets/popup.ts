// The details box that opens over a tree: a dialog at the bottom of the window. Esc, the close button or a
// click outside closes it, and focus goes back to what opened it (CONVENTIONS.md, Accessibility).
import { html, setHtml, type Raw } from "../core/dom";

export type Popup = {
  /** Shows the content. `opener` is scrolled clear of the box and gets the focus back on close. */
  open(content: Raw, opener: HTMLElement | null): void;
  close(): void;
  isOpen(): boolean;
  /** The dialog element, for delegated listeners on its content. */
  element: HTMLElement;
  destroy(): void;
};

export function createPopup(host: HTMLElement, labels: { dialog: string; close: string }, onClose: () => void): Popup {
  const backdrop = document.createElement("div");
  backdrop.className = "popback";
  backdrop.hidden = true;
  const dialog = document.createElement("aside");
  dialog.className = "popup";
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");
  dialog.setAttribute("aria-label", labels.dialog);
  dialog.setAttribute("aria-hidden", "true");
  host.append(backdrop, dialog);
  let opener: HTMLElement | null = null;
  let open = false;

  const shut = (tell: boolean): void => {
    if (!open) return;
    open = false;
    dialog.classList.remove("open");
    dialog.setAttribute("aria-hidden", "true");
    dialog.replaceChildren();
    backdrop.hidden = true;
    document.body.classList.remove("dlgpad");
    const back = opener;
    opener = null;
    if (tell) onClose();
    if (back?.isConnected) back.focus({ preventScroll: true });
  };
  const onKey = (event: KeyboardEvent): void => {
    if (event.key === "Escape" && open) shut(true);
  };
  const onBackdrop = (): void => shut(true);
  const onClick = (event: Event): void => {
    if ((event.target as Element).closest(".xclose")) shut(true);
  };
  document.addEventListener("keydown", onKey);
  backdrop.addEventListener("click", onBackdrop);
  dialog.addEventListener("click", onClick);

  return {
    element: dialog,
    isOpen: () => open,
    open(content, from) {
      open = true;
      opener = from;
      setHtml(dialog, html`<button type="button" class="xclose" aria-label="${labels.close}">×</button>${content}`);
      dialog.classList.add("open");
      dialog.setAttribute("aria-hidden", "false");
      dialog.scrollTop = 0;
      backdrop.hidden = false;
      document.body.classList.add("dlgpad");
      void dialog.offsetWidth; // the box must be laid out as visible before it can take the focus
      dialog.querySelector<HTMLElement>(".xclose")?.focus({ preventScroll: true });
      // Keep the box that was clicked visible above the dialog.
      requestAnimationFrame(() => {
        if (!open || !from?.isConnected) return;
        const rect = from.getBoundingClientRect();
        const limit = window.innerHeight - dialog.getBoundingClientRect().height - 24;
        if (rect.bottom > limit) window.scrollBy({ top: rect.bottom - limit });
        else if (rect.top < 8) window.scrollBy({ top: rect.top - 16 });
      });
    },
    close: () => shut(false),
    destroy() {
      shut(false);
      document.removeEventListener("keydown", onKey);
      backdrop.remove();
      dialog.remove();
    },
  };
}
