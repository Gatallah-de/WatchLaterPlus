/**
 * The in-page dialog: choose a list for a title (keyboard shortcut), or name a new list for
 * it ("New list…" in the context menu, or "New list…" in the list picker).
 */

import { parseSource, sourceHost } from "../core/source";
import { MAX_LIST_NAME_LENGTH, MAX_TITLE_LENGTH, normalizeTitle } from "../core/text";
import { send } from "../messaging/client";
import { savedToast } from "../messaging/feedback";
import { h } from "../ui/dom";
import { overlayRoot } from "./mount";
import { showToast } from "./toast";

/** The value of the "New list…" option; list ids are never empty. */
const NEW_LIST = "";

export interface DialogOptions {
  /** "pick": choose a list (or a new one); "new": name a new list. */
  mode: "pick" | "new";
  title: string;
}

export async function openDialog({ mode, title }: DialogOptions): Promise<void> {
  const response = await send({ type: "getState" });
  if (!response.ok) {
    showToast({ kind: "toast", message: response.error, error: true });
    return;
  }
  const { lists, items } = response.state;
  const root = overlayRoot();
  root.querySelector(".backdrop")?.remove();
  const returnFocus = document.activeElement;
  // Taken from the page itself; the background worker validates it again.
  const source = parseSource({ url: location.href, title: document.title });

  const titleInput = h("input", {
    id: "wlp-title",
    type: "text",
    maxlength: String(MAX_TITLE_LENGTH),
    autocomplete: "off",
    placeholder: "Type a title",
  });
  titleInput.value = normalizeTitle(title);

  const listSelect = h(
    "select",
    { id: "wlp-list" },
    ...lists.map((l) => h("option", { value: l.id }, l.name)),
    h("option", { value: NEW_LIST }, "New list…"),
  );
  // The list used last is the likeliest choice.
  listSelect.value = items[0]?.listId ?? lists[0]?.id ?? NEW_LIST;

  const nameInput = h("input", {
    id: "wlp-name",
    type: "text",
    maxlength: String(MAX_LIST_NAME_LENGTH),
    autocomplete: "off",
    placeholder: "e.g. Podcasts",
  });
  const listField = h(
    "div",
    { class: "field" },
    h("label", { for: "wlp-list" }, "List"),
    listSelect,
  );
  const nameField = h(
    "div",
    { class: "field" },
    h("label", { for: "wlp-name" }, "New list"),
    nameInput,
  );
  const error = h("p", { class: "error", role: "alert" });
  const saveButton = h("button", { type: "submit", class: "primary" }, "Save");

  const creating = () => mode === "new" || listSelect.value === NEW_LIST;
  const showFields = () => {
    listField.hidden = mode === "new";
    nameField.hidden = !creating();
  };
  showFields();
  listSelect.addEventListener("change", () => {
    showFields();
    if (creating()) nameInput.focus();
  });

  const form = h(
    "form",
    { class: "dialog", role: "dialog", "aria-modal": "true", "aria-labelledby": "wlp-heading" },
    h("h2", { id: "wlp-heading" }, mode === "new" ? "Save to a new list" : "Save to WatchLater+"),
    h("div", { class: "field" }, h("label", { for: "wlp-title" }, "Title"), titleInput),
    listField,
    nameField,
    source &&
      h("p", { class: "from" }, "From ", h("span", { title: source.url }, sourceHost(source))),
    error,
    h(
      "div",
      { class: "actions" },
      h(
        "button",
        {
          type: "button",
          onclick: () => {
            close();
          },
        },
        "Cancel",
      ),
      saveButton,
    ),
  );
  const backdrop = h("div", { class: "backdrop" }, form);

  function close() {
    backdrop.remove();
    if (returnFocus instanceof HTMLElement) returnFocus.focus({ preventScroll: true });
  }

  backdrop.addEventListener("mousedown", (event) => {
    if (event.target === backdrop) close();
  });
  form.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    } else if (event.key === "Tab") {
      trapFocus(event, form, root);
    }
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    void (async () => {
      saveButton.disabled = true;
      const message = await save();
      saveButton.disabled = false;
      if (message === null) close();
      else error.textContent = message;
    })();
  });

  /** Saves and shows the confirmation; returns an error message to show, or null when done. */
  async function save(): Promise<string | null> {
    const titleText = titleInput.value;
    if (!normalizeTitle(titleText)) {
      titleInput.focus();
      return "Type the title to save.";
    }
    if (creating()) {
      const created = await send({
        type: "createList",
        name: nameInput.value,
        addTitle: titleText,
        ...(source && { source }),
      });
      if (!created.ok) {
        nameInput.focus();
        return created.error;
      }
      if (created.item) {
        showToast(savedToast({ ok: true, item: created.item, added: true }, created.list.name));
      }
      return null;
    }
    const listId = listSelect.value;
    const added = await send({
      type: "addItem",
      listId,
      title: titleText,
      ...(source && { source }),
    });
    if (!added.ok) return added.error;
    showToast(savedToast(added, lists.find((l) => l.id === listId)?.name ?? ""));
    return null;
  }

  root.append(backdrop);
  const first = !titleInput.value ? titleInput : mode === "new" ? nameInput : listSelect;
  first.focus();
}

/** Keeps Tab and Shift+Tab inside the dialog. */
function trapFocus(event: KeyboardEvent, container: HTMLElement, root: ShadowRoot) {
  const focusable = [
    ...container.querySelectorAll<HTMLElement>("input, select, button:not(:disabled)"),
  ].filter((el) => !el.closest("[hidden]"));
  const first = focusable[0];
  const last = focusable.at(-1);
  if (!first || !last) return;
  if (event.shiftKey && root.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && root.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}
