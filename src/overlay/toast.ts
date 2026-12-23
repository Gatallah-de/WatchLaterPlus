/** A short confirmation in the corner of the page, with Undo after a save. */

import { send } from "../messaging/client";
import type { OverlayCall } from "../messaging/protocol";
import { h } from "../ui/dom";
import { overlayRoot } from "./mount";

const VISIBLE_MS = 6000;

export function showToast({ message, undoItemId, error }: OverlayCall & { kind: "toast" }): void {
  const root = overlayRoot();
  root.querySelector(".toast")?.remove();

  const text = h("span", { class: "toast__text" }, message);
  const close = () => {
    clearTimeout(timer);
    toast.remove();
  };
  const undo =
    undoItemId === undefined
      ? null
      : h(
          "button",
          {
            type: "button",
            class: "toast__undo",
            onclick: () => {
              undo?.remove();
              void send({ type: "deleteItems", ids: [undoItemId] }).then((response) => {
                text.textContent = response.ok ? "Removed." : response.error;
                restart(2500);
              });
            },
          },
          "Undo",
        );
  const toast = h(
    "div",
    { class: error ? "toast toast--error" : "toast", role: error ? "alert" : "status" },
    text,
    undo,
    h(
      "button",
      { type: "button", class: "toast__close", "aria-label": "Close", onclick: close },
      "×",
    ),
  );

  let timer: ReturnType<typeof setTimeout> | undefined;
  const restart = (ms = VISIBLE_MS) => {
    clearTimeout(timer);
    timer = setTimeout(close, ms);
  };
  // Stays while the pointer or the keyboard focus is on it.
  toast.addEventListener("mouseenter", () => {
    clearTimeout(timer);
  });
  toast.addEventListener("focusin", () => {
    clearTimeout(timer);
  });
  toast.addEventListener("mouseleave", () => {
    restart();
  });
  toast.addEventListener("focusout", () => {
    restart();
  });

  root.append(toast);
  restart();
}
