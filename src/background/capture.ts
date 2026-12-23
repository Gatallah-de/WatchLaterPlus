/**
 * What happens when the person saves something: a context menu click or the keyboard
 * shortcut. Browser APIs come in through {@link CaptureDeps}, so every path is unit-tested.
 *
 * Feedback appears in the page through the overlay. Where the overlay cannot be injected
 * (browser pages, the Web Store, PDF viewers), saving still works and the toolbar badge
 * confirms it; naming a list moves to the options page.
 */

import { addItem } from "../core/ops";
import type { Env, Item } from "../core/schema";
import { parseSource, type Source } from "../core/source";
import { savedToast } from "../messaging/feedback";
import type { OverlayCall } from "../messaging/protocol";
import type { Store } from "../store/store";
import { NEW_LIST_MENU_ID, listIdFromMenu } from "./menus";

export const SAVE_COMMAND = "save-selection";

export interface CaptureDeps {
  store: Store;
  env: Env;
  /** Injects the overlay into the tab and shows `call`; false if the tab cannot be scripted. */
  showInTab: (tabId: number, call: OverlayCall) => Promise<boolean>;
  flashBadge: (tabId: number, ok: boolean) => void;
  /** Opens the options page with these query parameters. */
  openOptions: (params: Record<string, string>) => Promise<void>;
  /** Told about every newly saved item (for automatic lookups). */
  onItemAdded?: (item: Item) => void;
}

/** The parts of `contextMenus.OnClickData` and `tabs.Tab` that are used. */
export interface MenuClick {
  menuItemId: string | number;
  selectionText?: string | undefined;
  pageUrl?: string | undefined;
}
export interface TabInfo {
  id?: number | undefined;
  title?: string | undefined;
}

export function createCapture({
  store,
  env,
  showInTab,
  flashBadge,
  openOptions,
  onItemAdded,
}: CaptureDeps) {
  async function saveToList(
    tabId: number,
    listId: string,
    title: string,
    source: Source | undefined,
  ): Promise<void> {
    const outcome = await store.update((state) => {
      const { state: next, result } = addItem(state, { listId, title, source }, env);
      const listName = state.lists.find((l) => l.id === listId)?.name ?? "";
      return { state: next, result: { result, listName } };
    });
    if (outcome.result.ok && outcome.result.added) onItemAdded?.(outcome.result.item);
    const call = savedToast(outcome.result, outcome.listName);
    if (!(await showInTab(tabId, call))) flashBadge(tabId, outcome.result.ok);
  }

  async function onMenuClick(info: MenuClick, tab?: TabInfo): Promise<void> {
    const tabId = tab?.id;
    if (tabId === undefined || tabId < 0) return;
    const title = info.selectionText ?? "";

    if (info.menuItemId === NEW_LIST_MENU_ID) {
      if (await showInTab(tabId, { kind: "newListDialog", title })) return;
      // The top-level page, even for a selection inside a frame: that is the page people know.
      const source = parseSource({ url: info.pageUrl, title: tab?.title });
      await openOptions({
        newListFor: title,
        ...(source && { fromUrl: source.url }),
        ...(source?.title && { fromTitle: source.title }),
      });
      return;
    }

    const listId = listIdFromMenu(info.menuItemId);
    if (listId === null) return;
    await saveToList(tabId, listId, title, parseSource({ url: info.pageUrl, title: tab?.title }));
  }

  async function onCommand(command: string, tab?: TabInfo): Promise<void> {
    const tabId = tab?.id;
    if (command !== SAVE_COMMAND || tabId === undefined || tabId < 0) return;
    // Only the page can read its selection, so without the overlay there is nothing to save.
    if (!(await showInTab(tabId, { kind: "saveDialog" }))) flashBadge(tabId, false);
  }

  return {
    onMenuClick: (info: MenuClick, tab?: TabInfo) => guard(tab, () => onMenuClick(info, tab)),
    onCommand: (command: string, tab?: TabInfo) => guard(tab, () => onCommand(command, tab)),
  };

  /** Errors end in the red badge rather than in nothing at all. */
  async function guard(tab: TabInfo | undefined, task: () => Promise<void>): Promise<void> {
    try {
      await task();
    } catch (error) {
      console.error("WatchLater+ could not save", error);
      if (tab?.id !== undefined && tab.id >= 0) flashBadge(tab.id, false);
    }
  }
}
