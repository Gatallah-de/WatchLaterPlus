import type { Page, Worker } from "@playwright/test";
import type { browser } from "wxt/browser";
import { aniListFrieren, openLibraryDune } from "../tests/lookup/fixtures";
import { expect, test } from "./fixtures";

declare const chrome: typeof browser;

/** A 1×1 PNG, so that the worker really decodes and shrinks a cover. */
const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

/**
 * Replaces the network in the service worker: the services answer with the fixtures and
 * covers with the PNG. Returns a function listing the requested URLs.
 */
async function fakeNetwork(worker: Worker) {
  await worker.evaluate(
    ({ openLibrary, aniList, png }) => {
      const g = globalThis as unknown as { fetch: typeof fetch; __requests: string[] };
      g.__requests = [];
      const json = (body: unknown) =>
        new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });
      g.fetch = (input) => {
        const url = typeof input === "string" ? input : (input as Request).url;
        g.__requests.push(url);
        if (url.startsWith("https://openlibrary.org/")) return Promise.resolve(json(openLibrary));
        if (url.startsWith("https://graphql.anilist.co")) return Promise.resolve(json(aniList));
        if (url.startsWith("https://api.themoviedb.org/")) {
          return Promise.resolve(new Response("{}", { status: 401 }));
        }
        const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
        return Promise.resolve(new Response(new Blob([bytes], { type: "image/png" })));
      };
    },
    { openLibrary: openLibraryDune, aniList: aniListFrieren, png: PNG },
  );
  return () =>
    worker.evaluate(() => (globalThis as unknown as { __requests: string[] }).__requests);
}

function send(page: Page, request: Record<string, unknown>) {
  return page.evaluate((r) => chrome.runtime.sendMessage(r), request);
}

test("finds details for an item, keeps the cover on the device, and undoes removing them", async ({
  openPage,
  serviceWorker,
}) => {
  const requests = await fakeNetwork(serviceWorker);
  const panel = await openPage("sidepanel.html");
  await send(panel, { type: "addItem", listId: "books", title: "Dune" });
  expect(await requests()).toEqual([]); // nothing is looked up unless asked

  await panel.locator(".item__title").click();
  await panel.getByRole("button", { name: "Find details on Open Library" }).click();
  const matches = panel.getByRole("list", { name: "Matches" }).getByRole("button");
  await expect(matches).toHaveCount(2);
  await matches.filter({ hasText: "Frank Herbert" }).first().click();

  await expect(panel.locator(".item__info")).toHaveText("1965 · Frank Herbert");
  await expect(panel.locator("img.cover")).toHaveAttribute("src", /^data:image\/jpeg;base64,/);
  await expect(panel.locator(".details__text a")).toHaveAttribute(
    "href",
    "https://openlibrary.org/works/OL893415W",
  );
  const sent = await requests();
  expect(new URL(sent[0] ?? "").searchParams.get("title")).toBe("Dune");
  expect(sent[1]).toBe("https://covers.openlibrary.org/b/id/11481354-M.jpg");

  await panel.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(panel.locator(".item__info")).toHaveCount(0);
  await panel.locator(".notice").getByRole("button", { name: "Undo" }).click();
  await expect(panel.locator(".item__info")).toHaveText("1965 · Frank Herbert");
});

test("explains what is missing before a list can be looked up", async ({
  openPage,
  serviceWorker,
}) => {
  await fakeNetwork(serviceWorker);
  const panel = await openPage("sidepanel.html");
  await send(panel, { type: "addItem", listId: "movies", title: "Dune" });
  await panel.locator(".item__title").click();
  await panel.getByRole("button", { name: "Find details on TMDB" }).click();
  await expect(panel.getByRole("alert")).toContainText(
    "Add your TMDB key in settings to look up movies and series.",
  );

  const options = await openPage("options.html");
  await options.getByLabel("What “Movies” holds").selectOption({ label: "Something else" });
  await expect(panel.locator(".details")).toContainText(
    "To look up items in “Movies”, choose what the list holds in settings.",
  );
});

test("saves the lookup settings and then looks up new items by itself", async ({
  openPage,
  serviceWorker,
}) => {
  const requests = await fakeNetwork(serviceWorker);
  const options = await openPage("options.html");

  await options.getByLabel("TMDB API key or read access token").fill("not a key");
  await options.getByRole("button", { name: "Save key" }).click();
  await expect(options.locator("#detailsStatus")).toContainText("does not look like a TMDB key");
  await options
    .getByLabel("TMDB API key or read access token")
    .fill("0123456789abcdef0123456789abcdef");
  await options.getByRole("button", { name: "Save key" }).click();
  await expect(options.locator("#detailsStatus")).toHaveText("Saved the TMDB key.");
  await expect(options.getByRole("button", { name: "Remove key" })).toBeVisible();

  await options.getByLabel(/Look up new items automatically/).check();
  await expect(options.locator("#detailsStatus")).toHaveText(
    "New items will be looked up as you save them.",
  );

  const panel = await openPage("sidepanel.html");
  await send(panel, { type: "addItem", listId: "anime", title: "Sousou no Frieren" });
  await expect(panel.locator(".item__info")).toHaveText("TV · 2023 · MADHOUSE");
  expect((await requests())[0]).toBe("https://graphql.anilist.co");

  // A backup never contains the key.
  const state = (await send(panel, { type: "getState" })) as { state: object };
  expect(JSON.stringify(state)).not.toContain("0123456789abcdef");
});

test("looks up the selected items, applying exact matches only", async ({
  openPage,
  serviceWorker,
}) => {
  await fakeNetwork(serviceWorker);
  const panel = await openPage("sidepanel.html");
  for (const title of ["Dune", "Dune Chronicles"]) {
    await send(panel, { type: "addItem", listId: "books", title });
  }
  await panel.getByLabel("Select all shown items").check();
  await panel.getByRole("toolbar").getByRole("button", { name: "Find details" }).click();
  await expect(panel.locator(".notice")).toHaveText(
    /Found details for 1 item\. No exact match for 1: open them to choose\./,
  );
  await expect(panel.locator(".item__info")).toHaveText(["1965 · Frank Herbert"]);
});
