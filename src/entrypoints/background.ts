import { browser } from "wxt/browser";
import { defineBackground } from "wxt/utils/define-background";
import { createCapture } from "../background/capture";
import { createHandler } from "../background/handlers";
import { thumbnail } from "../background/thumbnail";
import { menuEntries, menuSignature } from "../background/menus";
import { browserEnv, type List, type State } from "../core/schema";
import { createLookup } from "../lookup/service";
import { OVERLAY_GLOBAL, type OverlayCall } from "../messaging/protocol";
import { createSettingsStore } from "../store/settings";
import { STATE_KEY, createStore } from "../store/store";

export default defineBackground(() => {
  const store = createStore(browser.storage.local, browserEnv);
  const settings = createSettingsStore(browser.storage.local);
  const lookup = createLookup({
    store,
    area: browser.storage.local,
    // Looked up at call time, so the e2e tests can stand in for the network.
    fetch: (url, init) => globalThis.fetch(url, init),
    thumbnail,
    now: () => Date.now(),
  });
  const handle = createHandler(store, browserEnv, { lookup, settings });

  // Once per browser start: forget old cached answers and covers no item uses any more.
  const cleanUp = () =>
    browser.storage.local
      .get(null)
      .then((all) => lookup.cleanUp(all))
      .catch((error: unknown) => {
        console.warn("WatchLater+ could not clean up its cache", error);
      });

  // The toolbar button opens the library in the side panel. The setting persists, but setting
  // it on every start keeps it right after an update from a version that had a popup.
  browser.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch((error: unknown) => {
    console.error("Could not make the toolbar button open the side panel", error);
  });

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
  browser.runtime.onInstalled.addListener(() => {
    void buildMenuFromStore();
    void cleanUp();
  });
  browser.runtime.onStartup.addListener(() => {
    void buildMenuFromStore();
    void cleanUp();
  });

  // Whoever changed the lists, the menu follows.
  browser.storage.onChanged.addListener((changes, areaName) => {
    const next = changes[STATE_KEY]?.newValue as State | undefined;
    if (areaName === "local" && next) void updateMenu(next.lists);
  });

  /* ------------------------ saving: menu, shortcut ----------------------- */

  const capture = createCapture({
    store,
    env: browserEnv,
    showInTab,
    flashBadge,
    onItemAdded: (item) => void lookup.onItemAdded(item),
    openOptions: async (params) => {
      const url = new URL(browser.runtime.getURL("/options.html"));
      for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
      await browser.tabs.create({ url: url.href });
    },
  });
  browser.contextMenus.onClicked.addListener((info, tab) => void capture.onMenuClick(info, tab));
  browser.commands.onCommand.addListener((command, tab) => void capture.onCommand(command, tab));

  if (import.meta.env.MODE === "e2e") {
    // The e2e build lets Playwright run what a menu click or the shortcut would; neither can
    // be scripted from outside the browser. Production builds do not contain this.
    Object.assign(globalThis, { __watchLaterPlusTest: capture });
  }

  /**
   * Injects the overlay into the tab and shows `call`. The menu click or shortcut granted
   * `activeTab` for this tab, so no host permissions are needed. Fails on pages extensions
   * may not script, such as the browser's own pages and the Web Store.
   */
  async function showInTab(tabId: number, call: OverlayCall): Promise<boolean> {
    try {
      // Running the file again is harmless: the overlay sets itself up only once per page.
      await browser.scripting.executeScript({ target: { tabId }, files: ["/overlay.js"] });
      await browser.scripting.executeScript({
        target: { tabId },
        func: (name: string, overlayCall: OverlayCall) => {
          const show = (globalThis as Record<string, unknown>)[name];
          if (typeof show !== "function") throw new Error("The overlay did not load");
          (show as (c: OverlayCall) => void)(overlayCall);
        },
        args: [OVERLAY_GLOBAL, call],
      });
      return true;
    } catch {
      return false;
    }
  }

  function flashBadge(tabId: number, ok: boolean) {
    void browser.action.setBadgeBackgroundColor({ tabId, color: ok ? "#16a34a" : "#dc2626" });
    void browser.action.setBadgeText({ tabId, text: ok ? "✓" : "!" });
    setTimeout(() => void browser.action.setBadgeText({ tabId, text: "" }), 1500);
  }
});
