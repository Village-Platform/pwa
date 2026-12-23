import { useEffect, useRef } from "react";

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** What Tab can reach: a button with tabindex="-1" (an unselected tab) matches the selector but is skipped. */
const tabbable = (panel: HTMLElement) =>
  [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.tabIndex >= 0);

/** The open panels, oldest first: overlays stack, and only the top one may pull stray focus back. */
const openPanels: HTMLElement[] = [];

/**
 * Keyboard behavior for a modal: focus moves into it, Tab stays inside, Escape closes it, and focus
 * returns to where it was. Attach the returned ref to the dialog panel.
 */
export function useModal(onClose?: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const panel = ref.current;
    if (!panel) return;
    const previous = document.activeElement;
    openPanels.push(panel);
    (tabbable(panel)[0] ?? panel).focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close.current?.();
        return;
      }
      if (e.key !== "Tab") return;
      const items = tabbable(panel);
      if (!items.length) {
        e.preventDefault();
        if (openPanels.at(-1) === panel) panel.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      // Focus got out, e.g. the focused button was removed and left it on <body>.
      if (!panel.contains(document.activeElement)) {
        if (openPanels.at(-1) !== panel) return;
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
        return;
      }
      // The panel itself has the focus when it opened with nothing to focus yet.
      if (e.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      openPanels.splice(openPanels.lastIndexOf(panel), 1);
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, []);

  return ref;
}
