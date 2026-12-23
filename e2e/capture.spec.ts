/**
 * Saving from web pages: the overlay injected into the tab, its dialog and toast, and the
 * fallbacks for pages it cannot be injected into. Menu clicks and the shortcut cannot be
 * triggered from outside the browser, so these tests call what they would call through the
 * e2e build's hook (see fixtures.ts).
 */

import type { BrowserContext, Page, Worker } from "@playwright/test";
import type { browser } from "wxt/browser";
import type { MenuClick, TabInfo, createCapture } from "../src/background/capture";
import type { State } from "../src/core/schema";
import { expect, test } from "./fixtures";

declare const chrome: typeof browser;
type Hooks = ReturnType<typeof createCapture>;

const PAGE_TITLE = "Dune (2021) – Example";
const PAGE_HTML = `<!doctype html><title>${PAGE_TITLE}</title>
  <h1 id="heading">Dune</h1>
  <p>Text field: <input id="field" value="The Matrix"></p>
  <script>window.pageKeys = 0; document.addEventListener("keydown", () => window.pageKeys++);</script>`;

/** A page on a host the e2e build may script (example.test), or one it may not. */
async function openSite(context: BrowserContext, host = "example.test"): Promise<Page> {
  await context.route(`http://${host}/**`, (route) =>
    route.fulfill({ contentType: "text/html; charset=utf-8", body: PAGE_HTML }),
  );
  const page = await context.newPage();
  await page.goto(`http://${host}/film`);
  return page;
}

function activeTab(worker: Worker): Promise<TabInfo> {
  return worker.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    return { id: tab?.id, title: tab?.title };
  });
}

function menuClick(worker: Worker, info: MenuClick, tab: TabInfo) {
  return worker.evaluate(
    ([i, t]) =>
      (globalThis as unknown as { __watchLaterPlusTest: Hooks }).__watchLaterPlusTest.onMenuClick(
        i,
        t,
      ),
    [info, tab] as const,
  );
}

function shortcut(worker: Worker, tab: TabInfo) {
  return worker.evaluate(
    (t) =>
      (globalThis as unknown as { __watchLaterPlusTest: Hooks }).__watchLaterPlusTest.onCommand(
        "save-selection",
        t,
      ),
    tab,
  );
}

function stored(worker: Worker): Promise<State> {
  return worker.evaluate(async () => (await chrome.storage.local.get("state")).state as State);
}

async function selectHeading(page: Page) {
  await page.evaluate(() => {
    const range = document.createRange();
    range.selectNodeContents(document.getElementById("heading") as HTMLElement);
    getSelection()?.removeAllRanges();
    getSelection()?.addRange(range);
  });
}

test("context menu: saves with the page, confirms in the page, and Undo removes it", async ({
  context,
  serviceWorker,
}) => {
  const page = await openSite(context);
  const tab = await activeTab(serviceWorker);
  await menuClick(
    serviceWorker,
    { menuItemId: "add:movies", selectionText: "Dune", pageUrl: page.url() },
    tab,
  );

  const toast = page.getByRole("status");
  await expect(toast).toContainText("Saved “Dune” to Movies.");
  expect((await stored(serviceWorker)).items).toEqual([
    expect.objectContaining({
      title: "Dune",
      listId: "movies",
      source: { url: "http://example.test/film", title: PAGE_TITLE },
    }),
  ]);

  await toast.getByRole("button", { name: "Undo" }).click();
  await expect(toast).toContainText("Removed.");
  expect((await stored(serviceWorker)).items).toEqual([]);
});

test("context menu: says when the list already holds the title", async ({
  context,
  serviceWorker,
}) => {
  const page = await openSite(context);
  const tab = await activeTab(serviceWorker);
  const info = { menuItemId: "add:movies", selectionText: "Dune", pageUrl: page.url() };
  await menuClick(serviceWorker, info, tab);
  await menuClick(serviceWorker, { ...info, selectionText: "  dune " }, tab);
  await expect(page.getByRole("status")).toHaveText(/“Dune” is already in Movies\./);
  expect((await stored(serviceWorker)).items).toHaveLength(1);
});

test("context menu: names a new list in the page, refusing a name in use", async ({
  context,
  serviceWorker,
}) => {
  const page = await openSite(context);
  const tab = await activeTab(serviceWorker);
  await menuClick(
    serviceWorker,
    { menuItemId: "new-list", selectionText: "Dune", pageUrl: page.url() },
    tab,
  );

  const dialog = page.getByRole("dialog", { name: "Save to a new list" });
  await expect(dialog.getByLabel("Title")).toHaveValue("Dune");
  await expect(dialog.getByLabel("List", { exact: true })).toBeHidden();
  await expect(dialog.getByLabel("New list")).toBeFocused();
  await dialog.getByLabel("New list").fill("movies");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("There is already a list called “movies”.");

  await dialog.getByLabel("New list").fill("Sci-fi");
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("status")).toContainText("Saved “Dune” to Sci-fi.");
  const state = await stored(serviceWorker);
  const list = state.lists.find((l) => l.name === "Sci-fi");
  expect(state.items).toEqual([
    expect.objectContaining({ listId: list?.id, title: "Dune", source: expect.anything() }),
  ]);
});

test("shortcut: saves the selected text to the chosen list", async ({ context, serviceWorker }) => {
  const page = await openSite(context);
  await selectHeading(page);
  await shortcut(serviceWorker, await activeTab(serviceWorker));

  const dialog = page.getByRole("dialog", { name: "Save to WatchLater+" });
  await expect(dialog.getByLabel("Title")).toHaveValue("Dune");
  const list = dialog.getByLabel("List", { exact: true });
  await expect(list).toBeFocused();
  await expect(list).toHaveValue("movies");
  await list.selectOption({ label: "Books" });
  await dialog.getByRole("button", { name: "Save" }).click();

  await expect(page.getByRole("status")).toContainText("Saved “Dune” to Books.");
  expect((await stored(serviceWorker)).items).toEqual([
    expect.objectContaining({ listId: "books", title: "Dune", source: expect.anything() }),
  ]);
});

test("shortcut: reads a selection inside a text field, and Escape cancels", async ({
  context,
  serviceWorker,
}) => {
  const page = await openSite(context);
  await page.locator("#field").evaluate((input: HTMLInputElement) => {
    input.focus();
    input.setSelectionRange(4, 10);
  });
  await shortcut(serviceWorker, await activeTab(serviceWorker));

  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Title")).toHaveValue("Matrix");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.locator("#field")).toBeFocused(); // focus goes back to the page
  expect((await stored(serviceWorker)).items).toEqual([]);
});

test("shortcut: creates a list from the picker, and the last list used comes first", async ({
  context,
  serviceWorker,
}) => {
  const page = await openSite(context);
  const tab = await activeTab(serviceWorker);
  await shortcut(serviceWorker, tab); // nothing selected

  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Title")).toBeFocused();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("Type the title to save.");

  await dialog.getByLabel("Title").fill("Heat");
  await dialog.getByLabel("List", { exact: true }).selectOption({ label: "New list…" });
  await expect(dialog.getByLabel("New list")).toBeFocused();
  await dialog.getByLabel("New list").fill("Crime");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("status")).toContainText("Saved “Heat” to Crime.");

  await shortcut(serviceWorker, tab);
  await expect(page.getByRole("dialog").getByLabel("List", { exact: true })).toHaveValue(
    (await stored(serviceWorker)).lists.find((l) => l.name === "Crime")?.id ?? "",
  );
});

test("typing in the dialog does not trigger the page's keyboard shortcuts", async ({
  context,
  serviceWorker,
}) => {
  const page = await openSite(context);
  await shortcut(serviceWorker, await activeTab(serviceWorker));
  await page.getByRole("dialog").getByLabel("Title").pressSequentially("Alien");
  expect(await page.evaluate(() => (window as unknown as { pageKeys: number }).pageKeys)).toBe(0);
});

test("pages that cannot be scripted: saving still works, naming moves to the options page", async ({
  context,
  serviceWorker,
}) => {
  // other.test is outside the e2e build's host access, like chrome:// pages are for everyone.
  const page = await openSite(context, "other.test");
  const tab = await activeTab(serviceWorker);
  const info = { selectionText: "Dune", pageUrl: page.url() };

  await menuClick(serviceWorker, { ...info, menuItemId: "add:movies" }, tab);
  expect((await stored(serviceWorker)).items).toEqual([
    expect.objectContaining({ title: "Dune", source: { url: "http://other.test/film" } }),
  ]);
  const badge = await serviceWorker.evaluate(
    (tabId) => chrome.action.getBadgeText({ tabId }),
    tab.id ?? -1,
  );
  expect(badge).toBe("✓");
  await expect(page.locator("watchlater-plus-overlay")).toHaveCount(0);

  const optionsPage = context.waitForEvent("page");
  await menuClick(serviceWorker, { ...info, menuItemId: "new-list" }, tab);
  const options = await optionsPage;
  await expect(options.locator("#pendingTitle")).toHaveText(
    "Name the new list. “Dune” will be saved to it.",
  );
  expect(new URL(options.url()).searchParams.get("fromUrl")).toBe("http://other.test/film");
});
