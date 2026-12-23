import type { Page } from "@playwright/test";
import type { browser } from "wxt/browser";
import { expect, test } from "./fixtures";

/** Inside extension pages and the service worker, where page.evaluate() code runs. */
declare const chrome: typeof browser;

/** Sends a request to the background worker from an extension page, as the UI does. */
function send(page: Page, request: Record<string, unknown>) {
  return page.evaluate((r) => chrome.runtime.sendMessage(r), request);
}

async function itemTitles(page: Page): Promise<string[]> {
  const response = (await send(page, { type: "getState" })) as {
    state: { items: { title: string }[] };
  };
  return response.state.items.map((i) => i.title);
}

test("starts with the default lists", async ({ openPage }) => {
  const options = await openPage("options.html");
  await expect(options.locator("#lists h3")).toHaveText(["Movies (0)", "Books (0)", "Anime (0)"]);
});

test("creates a list on the options page and refuses a duplicate", async ({ openPage }) => {
  const options = await openPage("options.html");
  await options.getByLabel("New list name").fill("Podcasts");
  await options.getByRole("button", { name: "Add list" }).click();
  await expect(options.locator("#listStatus")).toHaveText("Created “Podcasts”.");
  await expect(options.getByRole("heading", { name: "Podcasts" })).toBeVisible();

  await options.getByLabel("New list name").fill("podcasts");
  await options.getByRole("button", { name: "Add list" }).click();
  await expect(options.locator("#listStatus")).toHaveText(
    "There is already a list called “podcasts”.",
  );
});

test("keeps all of 20 simultaneous saves", async ({ openPage }) => {
  const options = await openPage("options.html");
  const titles = Array.from({ length: 20 }, (_, i) => `Show ${i + 1}`);
  await Promise.all(
    titles.map((title) => send(options, { type: "addItem", listId: "anime", title })),
  );
  expect((await itemTitles(options)).sort()).toEqual([...titles].sort());
  await expect(options.getByRole("heading", { name: "Anime" })).toHaveText("Anime (20)");
});

test("popup lists saved items and deletes the selected ones", async ({ openPage }) => {
  const options = await openPage("options.html");
  for (const title of ["Alien", "Dune", "Heat"]) {
    await send(options, { type: "addItem", listId: "movies", title });
  }
  const popup = await openPage("popup.html");
  const deleteSelected = popup.locator("#deleteSelected");
  await expect(popup.locator(".row .title")).toHaveText(["Heat", "Dune", "Alien"]);
  await expect(deleteSelected).toBeDisabled();

  await popup.getByText("Heat").click(); // the whole row is the checkbox's label
  await popup.getByText("Alien").click();
  await expect(deleteSelected).toHaveText("Delete 2 selected");
  await deleteSelected.click();

  await expect(popup.locator(".row .title")).toHaveText(["Dune"]);
  await expect(deleteSelected).toBeDisabled();
});

test("restores a backup from version 1.x", async ({ openPage }) => {
  const options = await openPage("options.html");
  const backup = {
    version: 3,
    lists: [{ id: "watch", name: "To watch", createdAt: 1 }],
    items: [
      { id: "1", listId: "watch", title: "Dune", createdAt: 2 },
      { id: "2", listId: "watch", title: "Alien", createdAt: 3 },
    ],
    settings: {},
  };
  await options.locator("#importFile").setInputFiles({
    name: "watchlaterplus-backup.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(backup)),
  });
  options.once("dialog", (dialog) => void dialog.accept());
  await options.getByRole("button", { name: "Restore", exact: true }).click();

  await expect(options.locator("#backupStatus")).toHaveText("Restored 1 list and 2 items.");
  await expect(options.locator("#lists h3")).toHaveText(["To watch (2)"]);
});

test("refuses to restore a file that is not a backup", async ({ openPage }) => {
  const options = await openPage("options.html");
  await options.locator("#importFile").setInputFiles({
    name: "other.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"hello":"world"}'),
  });
  options.once("dialog", (dialog) => void dialog.accept());
  await options.getByRole("button", { name: "Restore", exact: true }).click();
  await expect(options.locator("#backupStatus")).toHaveText("This is not WatchLater+ data.");
  await expect(options.locator("#lists h3")).toHaveCount(3);
});

test("names a new list for a selection when the page could not ask", async ({ openPage }) => {
  const options = await openPage("options.html?newListFor=%22Serial%22");
  await expect(options.locator("#pendingTitle")).toHaveText(
    "Name the new list. “Serial” will be saved to it.",
  );
  await options.getByLabel("New list name").fill("Podcasts");
  await options.keyboard.press("Enter");
  await expect(options.locator("#listStatus")).toHaveText(
    "Created “Podcasts” and saved “Serial” to it.",
  );
  await expect(options.locator("#pendingTitle")).toBeHidden();
  expect(new URL(options.url()).search).toBe("");
  expect(await itemTitles(options)).toEqual(["Serial"]);
});

test("the content script asks for a list name inside web pages", async ({
  context,
  serviceWorker,
}) => {
  await context.route("http://example.test/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<p>Dune</p>" }),
  );
  const page = await context.newPage();
  await page.goto("http://example.test/");
  page.once("dialog", (dialog) => void dialog.accept("Podcasts"));

  const answer = await serviceWorker.evaluate(async () => {
    // Without the "tabs" permission tabs cannot be found by URL; the new page is the active one.
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    return chrome.tabs.sendMessage<object, unknown>(tab?.id ?? -1, { type: "askListName" });
  });
  expect(answer).toEqual({ name: "Podcasts" });
});

test("links each item to the page it was saved from", async ({ openPage }) => {
  const options = await openPage("options.html");
  const url = "https://www.imdb.com/title/tt1160419/";
  await send(options, {
    type: "addItem",
    listId: "movies",
    title: "Dune",
    source: { url, title: "Dune: Part One (2021) - IMDb" },
  });
  const optionsLink = options.locator("#lists a.source");
  await expect(optionsLink).toHaveText("imdb.com");
  await expect(optionsLink).toHaveAttribute("href", url);

  const popup = await openPage("popup.html");
  await expect(popup.locator(".row .sub")).toHaveText("Movies · imdb.com");
  await expect(popup.locator("a.source")).toHaveAttribute("rel", "noopener noreferrer");
});
