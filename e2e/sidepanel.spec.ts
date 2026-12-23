import type { Page } from "@playwright/test";
import type { browser } from "wxt/browser";
import { expect, test } from "./fixtures";

/** Inside extension pages, where page.evaluate() code runs. */
declare const chrome: typeof browser;

interface StoredItem {
  title: string;
  listId: string;
  status?: string;
  rating?: number;
  notes?: string;
  tags?: string[];
}

function send(page: Page, request: Record<string, unknown>) {
  return page.evaluate((r) => chrome.runtime.sendMessage(r), request);
}

async function storedItems(page: Page): Promise<StoredItem[]> {
  const response = (await send(page, { type: "getState" })) as { state: { items: StoredItem[] } };
  return response.state.items;
}

/** Saves the titles (the last one ends up on top) and opens the side panel in a tab. */
async function panelWith(
  openPage: (file: string) => Promise<Page>,
  ...items: [listId: string, title: string, source?: { url: string }][]
): Promise<Page> {
  const panel = await openPage("sidepanel.html");
  for (const [listId, title, source] of items) {
    await send(panel, { type: "addItem", listId, title, ...(source && { source }) });
  }
  return panel;
}

const titles = (panel: Page) => panel.locator(".item__title");

test("lists everything newest first and narrows it by search, list and status", async ({
  openPage,
}) => {
  const panel = await panelWith(
    openPage,
    ["movies", "Alien"],
    ["books", "Dune"],
    ["anime", "Pokémon"],
  );
  await expect(titles(panel)).toHaveText(["Pokémon", "Dune", "Alien"]);
  await expect(panel.locator(".bulk__all")).toHaveText("3 items");

  await panel.getByLabel("Search").fill("pokemon");
  await expect(titles(panel)).toHaveText(["Pokémon"]);
  await panel.getByLabel("Search").fill("");

  await panel.getByLabel("List").selectOption({ label: "Books" });
  await expect(titles(panel)).toHaveText(["Dune"]);
  await panel.getByLabel("List").selectOption({ label: "All lists" });

  await panel.getByRole("button", { name: "Done 0" }).click();
  await expect(panel.locator(".empty")).toHaveText("Nothing matches. Try other words or filters.");
});

test("edits status, rating, tags, notes and title in the item's details", async ({ openPage }) => {
  const panel = await panelWith(openPage, ["movies", "Dune"]);
  await titles(panel).first().click();
  const editor = panel.getByRole("group", { name: "Details of “Dune”" });

  await editor.getByRole("button", { name: "In progress" }).click();
  await expect(panel.locator(".pill")).toHaveText("In progress");
  await editor.getByRole("button", { name: "4 of 5" }).click();
  await expect(panel.getByRole("img", { name: "Rated 4 of 5" })).toBeVisible();

  await editor.getByLabel("Tags").fill("Sci-Fi, rewatch");
  await editor.getByLabel("Tags").press("Enter");
  await expect(panel.locator(".item__meta .tag")).toHaveText(["#sci-fi", "#rewatch"]);

  await editor.getByLabel("Notes").fill("See it in IMAX.");
  await editor.getByLabel("Title").fill("Dune: Part One");
  await editor.getByLabel("Title").press("Enter"); // the notes saved when they lost focus

  await expect(titles(panel)).toHaveText(["Dune: Part One"]);
  expect(await storedItems(panel)).toEqual([
    expect.objectContaining({
      title: "Dune: Part One",
      status: "inProgress",
      rating: 4,
      notes: "See it in IMAX.",
      tags: ["sci-fi", "rewatch"],
    }),
  ]);

  // A tag in the list filters by it.
  await panel.locator(".item__meta .tag", { hasText: "#rewatch" }).click();
  await expect(panel.getByLabel("Filter by tag")).toHaveValue("rewatch");
});

test("changes the selected items together and undoes it", async ({ openPage }) => {
  const panel = await panelWith(
    openPage,
    ["movies", "Alien"],
    ["movies", "Dune"],
    ["books", "Emma"],
  );
  await panel.getByLabel("Select “Alien”").check();
  await panel.getByLabel("Select “Emma”").check();
  await expect(panel.locator(".bulk__all")).toHaveText("2 selected");

  await panel.getByLabel("Set status").selectOption("done");
  await expect(panel.locator(".notice")).toContainText("Marked 2 items as Done.");
  await expect(panel.locator(".pill--done")).toHaveCount(2);

  await panel.getByRole("button", { name: "Undo" }).click();
  await expect(panel.locator(".pill")).toHaveCount(0);
  await expect(panel.locator(".notice")).toContainText("Undone: Marked 2 items as Done.");

  await panel.getByLabel("Move to").selectOption({ label: "Anime" });
  await expect(panel.locator(".notice")).toContainText("Moved 2 items to Anime.");
  expect((await storedItems(panel)).map((i) => [i.title, i.listId])).toEqual([
    ["Emma", "anime"],
    ["Dune", "movies"],
    ["Alien", "anime"],
  ]);

  await panel.getByLabel("Tag the selected items").fill("Classic");
  await panel.getByLabel("Tag the selected items").press("Enter");
  await expect(panel.locator(".item__meta .tag")).toHaveText(["#classic", "#classic"]);
});

test("deletes the selected items, and Ctrl+Z brings them back in place", async ({ openPage }) => {
  const panel = await panelWith(
    openPage,
    ["movies", "Alien"],
    ["movies", "Dune"],
    ["movies", "Heat"],
  );
  await panel.getByLabel("Select all shown items").check();
  await panel.getByLabel("Select “Dune”").uncheck();
  await panel.getByRole("toolbar").getByRole("button", { name: "Delete" }).click();

  await expect(titles(panel)).toHaveText(["Dune"]);
  await expect(panel.locator(".notice")).toContainText("Deleted 2 items.");

  await panel.locator("body").click({ position: { x: 5, y: 5 } }); // focus outside any field
  await panel.keyboard.press("Control+z");
  await expect(titles(panel)).toHaveText(["Heat", "Dune", "Alien"]);
});

test("follows changes made elsewhere and shows sources with their favicon", async ({
  openPage,
}) => {
  const url = "https://www.imdb.com/title/tt1160419/";
  const panel = await panelWith(openPage, ["movies", "Dune", { url }]);
  const icon = panel.locator("img.favicon");
  await expect(icon).toHaveAttribute("src", /\/_favicon\/\?pageUrl=https%3A%2F%2Fwww\.imdb\.com/);
  await expect(panel.locator(".item a.source")).toHaveText("imdb.com");

  const options = await openPage("options.html");
  await send(options, { type: "addItem", listId: "books", title: "Emma" });
  await expect(titles(panel)).toHaveText(["Emma", "Dune"]);
});
