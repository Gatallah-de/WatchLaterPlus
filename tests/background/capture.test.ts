import { describe, expect, it } from "vitest";
import { SAVE_COMMAND, createCapture } from "../../src/background/capture";
import { NEW_LIST_MENU_ID } from "../../src/background/menus";
import type { OverlayCall } from "../../src/messaging/protocol";
import { createStore } from "../../src/store/store";
import { memoryArea, testEnv } from "../helpers";

/** A capture with fake browser APIs; `scriptable: false` behaves like a browser page. */
function setup({ scriptable = true } = {}) {
  const env = testEnv();
  const store = createStore(memoryArea(), env);
  const shown: { tabId: number; call: OverlayCall }[] = [];
  const badges: { tabId: number; ok: boolean }[] = [];
  const opened: Record<string, string>[] = [];
  const added: string[] = [];
  const capture = createCapture({
    store,
    env,
    onItemAdded: (item) => added.push(item.title),
    showInTab: (tabId, call) => {
      if (scriptable) shown.push({ tabId, call });
      return Promise.resolve(scriptable);
    },
    flashBadge: (tabId, ok) => badges.push({ tabId, ok }),
    openOptions: (params) => {
      opened.push(params);
      return Promise.resolve();
    },
  });
  return { capture, store, shown, badges, opened, added };
}

const page = { pageUrl: "https://www.imdb.com/title/tt1160419/" };
const tab = { id: 7, title: "Dune (2021) - IMDb" };

describe("context menu: add to a list", () => {
  it("reports new items for automatic lookups, but not titles the list already holds", async () => {
    const { capture, added } = setup();
    await capture.onMenuClick({ menuItemId: "add:movies", selectionText: "Dune", ...page }, tab);
    await capture.onMenuClick({ menuItemId: "add:movies", selectionText: "dune", ...page }, tab);
    expect(added).toEqual(["Dune"]);
  });

  it("saves the selection with its page and confirms in the page with Undo", async () => {
    const { capture, store, shown, badges } = setup();
    await capture.onMenuClick({ menuItemId: "add:movies", selectionText: " Dune ", ...page }, tab);

    const [item] = (await store.read()).items;
    expect(item).toMatchObject({
      listId: "movies",
      title: "Dune",
      source: { url: page.pageUrl, title: tab.title },
    });
    expect(shown).toEqual([
      {
        tabId: 7,
        call: { kind: "toast", message: "Saved “Dune” to Movies.", undoItemId: item?.id },
      },
    ]);
    expect(badges).toEqual([]);
  });

  it("says so when the list already holds the title", async () => {
    const { capture, shown } = setup();
    await capture.onMenuClick({ menuItemId: "add:movies", selectionText: "Dune", ...page }, tab);
    await capture.onMenuClick({ menuItemId: "add:movies", selectionText: "DUNE", ...page }, tab);
    expect(shown[1]?.call).toEqual({ kind: "toast", message: "“Dune” is already in Movies." });
  });

  it("shows errors in the page", async () => {
    const { capture, shown } = setup();
    await capture.onMenuClick({ menuItemId: "add:gone", selectionText: "Dune", ...page }, tab);
    expect(shown[0]?.call).toEqual({
      kind: "toast",
      message: "That list no longer exists.",
      error: true,
    });
  });

  it("still saves on pages that cannot be scripted, confirming with the badge", async () => {
    const { capture, store, badges } = setup({ scriptable: false });
    await capture.onMenuClick(
      { menuItemId: "add:books", selectionText: "Dune", pageUrl: "chrome://newtab/" },
      { id: 3, title: "New Tab" },
    );
    const [item] = (await store.read()).items;
    expect(item).toMatchObject({ listId: "books", title: "Dune" });
    expect(item).not.toHaveProperty("source");
    expect(badges).toEqual([{ tabId: 3, ok: true }]);
  });

  it("ignores clicks without a usable tab", async () => {
    const { capture, store, shown } = setup();
    await capture.onMenuClick({ menuItemId: "add:movies", selectionText: "Dune" });
    await capture.onMenuClick({ menuItemId: "add:movies", selectionText: "Dune" }, { id: -1 });
    expect((await store.read()).items).toEqual([]);
    expect(shown).toEqual([]);
  });
});

describe("context menu: new list", () => {
  it("opens the dialog in the page", async () => {
    const { capture, shown, opened } = setup();
    await capture.onMenuClick(
      { menuItemId: NEW_LIST_MENU_ID, selectionText: "Dune", ...page },
      tab,
    );
    expect(shown).toEqual([{ tabId: 7, call: { kind: "newListDialog", title: "Dune" } }]);
    expect(opened).toEqual([]);
  });

  it("moves to the options page, with the page, where the dialog cannot open", async () => {
    const { capture, opened } = setup({ scriptable: false });
    await capture.onMenuClick(
      { menuItemId: NEW_LIST_MENU_ID, selectionText: "Dune", ...page },
      tab,
    );
    expect(opened).toEqual([{ newListFor: "Dune", fromUrl: page.pageUrl, fromTitle: tab.title }]);
  });
});

describe("keyboard shortcut", () => {
  it("opens the save dialog in the page", async () => {
    const { capture, shown } = setup();
    await capture.onCommand(SAVE_COMMAND, tab);
    expect(shown).toEqual([{ tabId: 7, call: { kind: "saveDialog" } }]);
  });

  it("shows the red badge where the page cannot be scripted", async () => {
    const { capture, badges } = setup({ scriptable: false });
    await capture.onCommand(SAVE_COMMAND, tab);
    expect(badges).toEqual([{ tabId: 7, ok: false }]);
  });

  it("ignores other commands", async () => {
    const { capture, shown, badges } = setup();
    await capture.onCommand("something-else", tab);
    expect([shown, badges]).toEqual([[], []]);
  });
});

it("turns unexpected failures into the red badge", async () => {
  const env = testEnv();
  const badges: boolean[] = [];
  const capture = createCapture({
    store: createStore(memoryArea(), env),
    env,
    showInTab: () => Promise.reject(new Error("boom")),
    flashBadge: (_tabId, ok) => badges.push(ok),
    openOptions: () => Promise.resolve(),
  });
  await capture.onCommand(SAVE_COMMAND, tab);
  expect(badges).toEqual([false]);
});
