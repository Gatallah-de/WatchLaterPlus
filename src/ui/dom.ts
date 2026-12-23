/** Small DOM helpers for the options page and the overlay. */

import { sourceHost, type Source } from "../core/source";

type Child = Node | string | null | undefined | false;
type Attr = string | boolean | undefined | ((event: Event) => void);

/**
 * `h("button", { class: "mini", onclick: save }, "Save")`. Attributes named `on…` with a
 * function become event listeners, `true` sets an empty attribute, `false`/`undefined` skip it.
 * Text children are inserted as text, never parsed as HTML.
 */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, Attr> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (typeof value === "function") element.addEventListener(name.slice(2), value);
    else if (value === true) element.setAttribute(name, "");
    else if (typeof value === "string") element.setAttribute(name, value);
  }
  for (const child of children) {
    if (child !== null && child !== undefined && child !== false) element.append(child);
  }
  return element;
}

/**
 * The element with this id, checked to be of the expected kind. Throws otherwise, which
 * means the HTML and the script disagree.
 */
export function byId<T extends HTMLElement>(
  id: string,
  kind: abstract new () => T = HTMLElement as unknown as abstract new () => T,
): T {
  const element = document.getElementById(id);
  if (!(element instanceof kind)) throw new Error(`#${id} is missing or not a ${kind.name}`);
  return element;
}

/** A link to the page an item came from, shown as its host name. */
export function sourceLink(source: Source): HTMLAnchorElement {
  return h(
    "a",
    {
      class: "source",
      href: source.url,
      target: "_blank",
      rel: "noopener noreferrer",
      title: source.title ? `${source.title}\n${source.url}` : source.url,
    },
    sourceHost(source),
  );
}

export function downloadFile(fileName: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = h("a", { href: url, download: fileName });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

/** Shows a status line: a short confirmation or an error, read out by screen readers. */
export function showStatus(element: HTMLElement, text: string, kind: "info" | "error" = "info") {
  element.textContent = text;
  element.classList.toggle("status--error", kind === "error");
}
