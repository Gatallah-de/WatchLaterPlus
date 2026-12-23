import { browser } from "wxt/browser";
import { SAVE_COMMAND } from "../../background/capture";
import {
  allListsCsv,
  backupFileName,
  backupJson,
  listCsv,
  listCsvFileName,
} from "../../core/export";
import { KINDS, KIND_LABELS, isKind, type List, type State } from "../../core/schema";
import { parseSource } from "../../core/source";
import { normalizeTitle } from "../../core/text";
import { onDataChanged, send } from "../../messaging/client";
import { byId, downloadFile, h, showStatus, sourceLink } from "../../ui/dom";
import "../../ui/styles.css";

const listsBox = byId("lists");
const form = byId("newListForm", HTMLFormElement);
const nameInput = byId("newListName", HTMLInputElement);
const pendingNote = byId("pendingTitle");
const listStatus = byId("listStatus");
const backupStatus = byId("backupStatus");
const exportCsvAllButton = byId("exportCsvAll", HTMLButtonElement);
const importFile = byId("importFile", HTMLInputElement);
const importButton = byId("importButton", HTMLButtonElement);
const autoLookup = byId("autoLookup", HTMLInputElement);
const tmdbForm = byId("tmdbForm", HTMLFormElement);
const tmdbKey = byId("tmdbKey", HTMLInputElement);
const tmdbRemove = byId("tmdbRemove", HTMLButtonElement);
const detailsStatus = byId("detailsStatus");

let state: State | undefined;

/* ------------------------------- lists ------------------------------- */

function render(next: State) {
  state = next;
  listsBox.replaceChildren(...next.lists.map((list) => renderList(next, list)));
  listsBox.removeAttribute("aria-busy");
  exportCsvAllButton.disabled = next.items.length === 0;
}

function renderList(current: State, list: List): HTMLElement {
  const items = current.items.filter((i) => i.listId === list.id);
  const only = current.lists.length === 1;
  return h(
    "section",
    { "aria-label": list.name },
    h(
      "div",
      { class: "list-header" },
      h("h3", {}, list.name, h("span", { class: "count" }, ` (${items.length})`)),
      h(
        "div",
        { class: "list-actions" },
        kindSelect(list),
        h(
          "button",
          {
            type: "button",
            class: "mini",
            disabled: items.length === 0,
            onclick: () => {
              downloadFile(listCsvFileName(list.name), listCsv(current, list.id), "text/csv");
            },
          },
          "Export CSV",
        ),
        h(
          "button",
          {
            type: "button",
            class: "mini danger",
            disabled: only,
            title: only ? "Your only list cannot be deleted" : undefined,
            onclick: () => void deleteList(list, items.length),
          },
          "Delete list",
        ),
      ),
    ),
    h(
      "ul",
      {},
      ...(items.length === 0
        ? [h("li", { class: "host" }, "Empty")]
        : items.map((item) =>
            h(
              "li",
              {},
              h(
                "span",
                { class: "item-text" },
                item.title,
                item.source && h("span", { class: "sub" }, " · ", sourceLink(item.source)),
              ),
              h(
                "button",
                {
                  type: "button",
                  class: "item-delete",
                  "aria-label": `Delete “${item.title}”`,
                  onclick: () => void deleteItem(item.id),
                },
                "✕",
              ),
            ),
          )),
    ),
  );
}

/** "Holds: Books": decides where the list's items are looked up. */
function kindSelect(list: List): HTMLElement {
  const select = h(
    "select",
    {
      class: "mini-select",
      "aria-label": `What “${list.name}” holds`,
      onchange: (event) => {
        const value = (event.currentTarget as HTMLSelectElement).value;
        void send({ type: "setListKind", id: list.id, kind: isKind(value) ? value : null }).then(
          (response) => {
            if (!response.ok) showStatus(listStatus, response.error, "error");
          },
        );
      },
    },
    ...KINDS.map((kind) =>
      h("option", { value: kind, selected: list.kind === kind }, KIND_LABELS[kind]),
    ),
    h("option", { value: "", selected: !list.kind }, "Something else"),
  );
  return h("label", { class: "kind" }, h("span", { class: "host" }, "Holds "), select);
}

async function deleteList(list: List, itemCount: number) {
  const question =
    itemCount > 0
      ? `Delete “${list.name}” and its ${itemCount} item${itemCount === 1 ? "" : "s"}? This cannot be undone.`
      : `Delete “${list.name}”?`;
  if (!confirm(question)) return;
  const response = await send({ type: "deleteList", id: list.id });
  if (response.ok) showStatus(listStatus, `Deleted “${list.name}”.`);
  else showStatus(listStatus, response.error, "error");
}

async function deleteItem(id: string) {
  const response = await send({ type: "deleteItems", ids: [id] });
  if (!response.ok) showStatus(listStatus, response.error, "error");
}

/* ------------------------------ new list ----------------------------- */

/** Set when "New list…" in the context menu could not ask inside the page. */
const params = new URLSearchParams(location.search);
let pendingTitle = normalizeTitle(params.get("newListFor") ?? "");
const pendingSource = parseSource({ url: params.get("fromUrl"), title: params.get("fromTitle") });

function showPending() {
  pendingNote.hidden = !pendingTitle;
  pendingNote.textContent = pendingTitle
    ? `Name the new list. “${pendingTitle}” will be saved to it.`
    : "";
  if (pendingTitle) nameInput.focus();
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  void (async () => {
    const response = await send({
      type: "createList",
      name: nameInput.value,
      ...(pendingTitle && { addTitle: pendingTitle, source: pendingSource }),
    });
    if (!response.ok) {
      showStatus(listStatus, response.error, "error");
      return;
    }
    nameInput.value = "";
    const saved = response.item ? ` and saved “${response.item.title}” to it` : "";
    showStatus(listStatus, `Created “${response.list.name}”${saved}.`);
    pendingTitle = "";
    history.replaceState(null, "", location.pathname);
    showPending();
  })();
});

/* --------------------------- backup / restore ------------------------ */

byId("exportJson").addEventListener("click", () => {
  if (state) downloadFile(backupFileName(new Date()), backupJson(state), "application/json");
});

exportCsvAllButton.addEventListener("click", () => {
  if (state) downloadFile("watchlater-plus-all-lists.csv", allListsCsv(state), "text/csv");
});

importFile.addEventListener("change", () => {
  importButton.disabled = !importFile.files?.length;
});

importButton.addEventListener("click", () => {
  void (async () => {
    const file = importFile.files?.[0];
    if (!file) return;
    let data: unknown;
    try {
      data = JSON.parse(await file.text());
    } catch {
      showStatus(backupStatus, `“${file.name}” is not a JSON file.`, "error");
      return;
    }
    if (!confirm("Replace all your current lists and items with this backup?")) return;
    const response = await send({ type: "importState", data });
    if (!response.ok) {
      showStatus(backupStatus, response.error, "error");
      return;
    }
    importFile.value = "";
    importButton.disabled = true;
    showStatus(
      backupStatus,
      `Restored ${response.lists} list${response.lists === 1 ? "" : "s"} and ${response.items} item${response.items === 1 ? "" : "s"}.`,
    );
  })();
});

/* ------------------------------ shortcut ----------------------------- */

void browser.commands.getAll().then((commands) => {
  const shortcut = commands.find((c) => c.name === SAVE_COMMAND)?.shortcut;
  byId("shortcut").textContent = shortcut || "no shortcut set";
});

byId("openShortcuts").addEventListener("click", () => {
  // Edge opens chrome:// addresses as their edge:// counterparts.
  void browser.tabs.create({ url: "chrome://extensions/shortcuts" });
});

/* --------------------------- looking up details ----------------------- */

async function loadSettings() {
  const response = await send({ type: "getSettings" });
  if (!response.ok) {
    showStatus(detailsStatus, response.error, "error");
    return;
  }
  autoLookup.checked = response.settings.autoLookup;
  tmdbRemove.hidden = !response.settings.tmdbKey;
  tmdbKey.placeholder = response.settings.tmdbKey
    ? "A key is saved. Paste another to replace it"
    : "API key or read access token";
}

async function saveSettings(changes: { autoLookup?: boolean; tmdbKey?: string }, done: string) {
  const response = await send({ type: "updateSettings", changes });
  if (!response.ok) {
    showStatus(detailsStatus, response.error, "error");
    return;
  }
  showStatus(detailsStatus, done);
  tmdbKey.value = "";
  await loadSettings();
}

autoLookup.addEventListener("change", () => {
  void saveSettings(
    { autoLookup: autoLookup.checked },
    autoLookup.checked
      ? "New items will be looked up as you save them."
      : "Automatic lookups are off.",
  );
});

tmdbForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!tmdbKey.value.trim()) return;
  void saveSettings({ tmdbKey: tmdbKey.value }, "Saved the TMDB key.");
});

tmdbRemove.addEventListener("click", () => {
  void saveSettings({ tmdbKey: "" }, "Removed the TMDB key.");
});

/* -------------------------------- load ------------------------------- */

async function load() {
  const response = await send({ type: "getState" });
  if (response.ok) render(response.state);
  else showStatus(listStatus, `Could not load your lists: ${response.error}`, "error");
}

onDataChanged(() => void load());
showPending();
void load();
void loadSettings();
