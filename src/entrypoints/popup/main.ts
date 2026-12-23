import { browser } from "wxt/browser";
import type { State } from "../../core/schema";
import { onDataChanged, send } from "../../messaging/client";
import { byId, h, showStatus, sourceLink } from "../../ui/dom";
import "../../ui/styles.css";

const itemsBox = byId("items");
const deleteSelectedButton = byId("deleteSelected", HTMLButtonElement);
const status = byId("status");

function checkedIds(): string[] {
  return [...itemsBox.querySelectorAll<HTMLInputElement>("input[type=checkbox]:checked")].map(
    (box) => box.value,
  );
}

function updateDeleteSelected() {
  const count = checkedIds().length;
  deleteSelectedButton.disabled = count === 0;
  deleteSelectedButton.textContent = count > 1 ? `Delete ${count} selected` : "Delete selected";
}

function render(state: State) {
  const listNames = new Map(state.lists.map((l) => [l.id, l.name]));
  const keep = new Set(checkedIds());
  itemsBox.replaceChildren();
  if (state.items.length === 0) {
    itemsBox.append(
      h(
        "p",
        { class: "sub" },
        "Nothing saved yet. Select text on a page, then right-click it or press the WatchLater+ shortcut (Alt+Shift+S unless you changed it).",
      ),
    );
  }
  for (const item of state.items) {
    const checkbox = h("input", { type: "checkbox", value: item.id, checked: keep.has(item.id) });
    itemsBox.append(
      h(
        "div",
        { class: "row" },
        h(
          "label",
          { class: "row__label" },
          checkbox,
          h(
            "span",
            { class: "row__text" },
            h("span", { class: "title", title: item.title }, item.title),
            h(
              "span",
              { class: "sub" },
              listNames.get(item.listId) ?? "",
              item.source && " · ",
              item.source && sourceLink(item.source),
            ),
          ),
        ),
        h(
          "button",
          {
            type: "button",
            class: "del",
            "aria-label": `Delete “${item.title}”`,
            onclick: () => void remove([item.id]),
          },
          "✕",
        ),
      ),
    );
  }
  itemsBox.removeAttribute("aria-busy");
  updateDeleteSelected();
}

async function load() {
  const response = await send({ type: "getState" });
  if (response.ok) render(response.state);
  else showStatus(status, `Could not load your lists: ${response.error}`, "error");
}

async function remove(ids: string[]) {
  if (ids.length === 0) return;
  const response = await send({ type: "deleteItems", ids });
  if (!response.ok) showStatus(status, `Could not delete: ${response.error}`, "error");
  // The list re-renders through onDataChanged.
}

itemsBox.addEventListener("change", updateDeleteSelected);
deleteSelectedButton.addEventListener("click", () => void remove(checkedIds()));
document.addEventListener("keydown", (event) => {
  if (event.key === "Delete" && checkedIds().length > 0) void remove(checkedIds());
});
byId("openOptions").addEventListener("click", () => {
  void browser.runtime.openOptionsPage();
  window.close();
});

onDataChanged(() => void load());
void load();
