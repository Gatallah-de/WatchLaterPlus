/**
 * The overlay lives in a shadow root on its own element, so the page's styles cannot change
 * it and its styles cannot leak into the page. In production the root is closed: scripts of
 * the page cannot read what is typed into it. The e2e build opens it so tests can reach it.
 */

import css from "./overlay.css?inline";

let root: ShadowRoot | undefined;
let host: HTMLElement | undefined;

export function overlayRoot(): ShadowRoot {
  if (root && host?.isConnected) return root;
  host = document.createElement("watchlater-plus-overlay");
  host.style.cssText =
    "all: initial; position: fixed; top: 0; left: 0; width: 0; height: 0; z-index: 2147483647;";
  root = host.attachShadow({ mode: import.meta.env.MODE === "e2e" ? "open" : "closed" });
  const style = document.createElement("style");
  style.textContent = css;
  root.append(style);
  // Typing in the overlay must not trigger the page's keyboard shortcuts.
  for (const type of ["keydown", "keyup", "keypress"]) {
    root.addEventListener(type, (event) => {
      event.stopPropagation();
    });
  }
  // documentElement rather than body: single-page apps often replace the body.
  document.documentElement.append(host);
  return root;
}
