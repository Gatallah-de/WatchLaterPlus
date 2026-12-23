import { browser, type Browser } from "wxt/browser";
import { defineBackground } from "wxt/utils/define-background";
import { createHandler, createListWithTitle } from "../background/handlers";
import { NEW_LIST_MENU_ID, listIdFromMenu, menuEntries, menuSignature } from "../background/menus";
import { addItem } from "../core/ops";
import { browserEnv, type List, type State } from "../core/schema";
import { parseSource, type Source } from "../core/source";
import type { TabRequest, TabResponses } from "../messaging/protocol";
import { STATE_KEY, createStore } from "../store/store";

export default defineBackground(() => {
  const store = createStore(browser.storage.local, browserEnv);
  const handle = createHandler(store, browserEnv);

  /* ------------------------------ messages ------------------------------ */

  browser.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
    if (sender.id !== browser.runtime.id) return false;
    void handle(message).then(sendResponse);
    return true; // the response is sent asynchronously
  });

  /* ---------------------------- context menu ---------------------------- */

  let menuWork: Promise<void> = Promise.resolve();
  let builtSignature: string | undefined;

  /** Rebuilds the menu when the lists changed. Builds run one after another. */
  function updateMenu(lists: readonly List[]): Promise<void> {
    menuWork = menuWork.then(async () => {
      const signature = menuSignature(lists);
      if (signature === builtSignature) return;
      await browser.contextMenus.removeAll();
      for (const entry of menuEntries(lists)) {
        await new Promise<void>((resolve) => {
          browser.contextMenus.create({ ...entry, contexts: ["selection"] }, () => {
            const error = browser.runtime.lastError;
            if (error) console.warn("Could not add menu entry", entry.id, error.message);
            resolve();
          });
        });
      }
      builtSignature = signature;
    });
    return menuWork.catch((error: unknown) => {
      console.error("Could not build the context menu", error);
    });
  }

  const buildMenuFromStore = () =>
    store.read().then(
      (state) => updateMenu(state.lists),
      (error: unknown) => {
        console.error("Could not read the lists", error);
      },
    );
  browser.runtime.onInstalled.addListener(() => void buildMenuFromStore());
  browser.runtime.onStartup.addListener(() => void buildMenuFromStore());

  // Whoever changed the lists, the menu follows.
  browser.storage.onChanged.addListener((changes, areaName) => {
    const next = changes[STATE_KEY]?.newValue as State | undefined;
    if (areaName === "local" && next) void updateMenu(next.lists);
  });

  browser.contextMenus.onClicked.addListener((info, tab) => {
    void onMenuClick(info, tab).catch((error: unknown) => {
      console.error("Could not save the selection", error);
      flashBadge(tab?.id, false);
    });
  });

  async function onMenuClick(info: Browser.contextMenus.OnClickData, tab?: Browser.tabs.Tab) {
    const title = info.selectionText ?? "";
    // The top-level page, even for a selection inside a frame: that is the page people know.
    const source = parseSource({ url: info.pageUrl, title: tab?.title });
    if (info.menuItemId === NEW_LIST_MENU_ID) {
      await newListFromSelection(title, source, tab?.id);
      return;
    }
    const listId = listIdFromMenu(info.menuItemId);
    if (listId === null) return;
    const result = await store.update((s) => addItem(s, { listId, title, source }, browserEnv));
    flashBadge(tab?.id, result.ok);
  }

  async function newListFromSelection(
    title: string,
    source: Source | undefined,
    tabId: number | undefined,
  ) {
    const answer = tabId === undefined ? undefined : await askTab(tabId, { type: "askListName" });
    if (answer === undefined || tabId === undefined) {
      // No content script here (browser pages, PDFs, tabs opened before installing):
      // the options page asks for the name instead.
      const url = new URL(browser.runtime.getURL("/options.html"));
      url.searchParams.set("newListFor", title);
      if (source) url.searchParams.set("fromUrl", source.url);
      if (source?.title) url.searchParams.set("fromTitle", source.title);
      await browser.tabs.create({ url: url.href });
      return;
    }
    if (answer.name === null) return; // cancelled
    const result = await createListWithTitle(store, browserEnv, answer.name, title, source);
    flashBadge(tabId, result.ok);
    if (!result.ok) await askTab(tabId, { type: "showError", message: result.error });
  }

  /** Sends a message to the tab's content script; undefined if there is none. */
  async function askTab<R extends TabRequest>(
    tabId: number,
    request: R,
  ): Promise<TabResponses[R["type"]] | undefined> {
    try {
      return await browser.tabs.sendMessage<R, TabResponses[R["type"]] | undefined>(tabId, request);
    } catch {
      return undefined;
    }
  }

  function flashBadge(tabId: number | undefined, ok: boolean) {
    if (tabId === undefined) return;
    void browser.action.setBadgeBackgroundColor({ tabId, color: ok ? "#16a34a" : "#dc2626" });
    void browser.action.setBadgeText({ tabId, text: ok ? "✓" : "!" });
    setTimeout(() => void browser.action.setBadgeText({ tabId, text: "" }), 1500);
  }
});
