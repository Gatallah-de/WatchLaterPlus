import { describe, expect, it } from "vitest";
import { createHandler } from "../../src/background/handlers";
import type { Item } from "../../src/core/schema";
import { createLookup } from "../../src/lookup/service";
import { createSettingsStore } from "../../src/store/settings";
import { STATE_VERSION } from "../../src/core/schema";
import { STATE_KEY, createStore } from "../../src/store/store";
import { memoryArea, testEnv } from "../helpers";

function setup(initial: Record<string, unknown> = {}) {
  const env = testEnv();
  const area = memoryArea(initial);
  return { area, handle: createHandler(createStore(area, env), env) };
}

describe("background request handling", () => {
  it("answers getState with the stored state", async () => {
    const { handle } = setup();
    const response = await handle({ type: "getState" });
    expect(response).toMatchObject({ ok: true, state: { version: STATE_VERSION } });
  });

  it("creates a list and saves the pending title to it in one step", async () => {
    const { handle, area } = setup();
    const writesBefore = area.writes;
    const response = await handle({ type: "createList", name: "Podcasts", addTitle: "Serial" });
    expect(response).toMatchObject({
      ok: true,
      list: { name: "Podcasts" },
      item: { title: "Serial" },
    });
    // read (writes defaults) + one write for both changes
    expect(area.writes - writesBefore).toBe(2);
  });

  it("creates the list even if the pending title is empty", async () => {
    const { handle } = setup();
    const response = await handle({ type: "createList", name: "Podcasts", addTitle: "  " });
    expect(response).toMatchObject({ ok: true, list: { name: "Podcasts" } });
    expect(response).not.toHaveProperty("item");
  });

  it("adds, deletes items and deletes lists", async () => {
    const { handle } = setup();
    const added = await handle({ type: "addItem", listId: "movies", title: "Dune" });
    expect(added).toMatchObject({ ok: true, added: true });
    const id = added.ok && "item" in added ? (added.item as { id: string }).id : "";
    expect(await handle({ type: "deleteItems", ids: [id] })).toMatchObject({
      ok: true,
      deleted: 1,
      items: [{ id, title: "Dune" }],
    });
    expect(await handle({ type: "deleteList", id: "books" })).toEqual({
      ok: true,
      deleted: 0,
      moved: 0,
    });
  });

  it("changes, moves and restores items, so that each change can be undone", async () => {
    const { handle } = setup();
    const added = await handle({ type: "addItem", listId: "movies", title: "Dune" });
    const id = added.ok && "item" in added ? (added.item as { id: string }).id : "";

    const updated = await handle({
      type: "updateItems",
      ids: [id],
      changes: { status: "done", rating: 4, tags: ["Sci-Fi"] },
    });
    expect(updated).toMatchObject({ ok: true, updated: 1, before: [{ id, title: "Dune" }] });
    const moved = await handle({ type: "moveItems", ids: [id], listId: "books" });
    expect(moved).toMatchObject({ ok: true, moved: 1, skipped: 0 });

    const before = updated.ok && "before" in updated ? updated.before : [];
    expect(await handle({ type: "restoreItems", items: before })).toEqual({
      ok: true,
      restored: 1,
      skipped: 0,
    });
    const state = await handle({ type: "getState" });
    expect(state.ok && "state" in state && state.state.items).toEqual([
      { id, listId: "movies", title: "Dune", createdAt: expect.any(Number) as number },
    ]);
  });

  it("saves and validates settings, and reports new items for automatic lookups", async () => {
    const env = testEnv();
    const area = memoryArea();
    const store = createStore(area, env);
    const added: string[] = [];
    const lookup = {
      ...createLookup({
        store,
        area,
        fetch: () => Promise.reject(new Error("no network in this test")),
        thumbnail: () => Promise.resolve(""),
        now: () => 0,
      }),
      onItemAdded: (item: Item) => {
        added.push(item.title);
        return Promise.resolve();
      },
    };
    const handle = createHandler(store, env, { lookup, settings: createSettingsStore(area) });

    expect(await handle({ type: "getSettings" })).toEqual({
      ok: true,
      settings: { autoLookup: false, tmdbKey: "" },
    });
    expect(
      await handle({
        type: "updateSettings",
        changes: { tmdbKey: " 0123456789abcdef0123456789abcdef " },
      }),
    ).toEqual({
      ok: true,
      settings: { autoLookup: false, tmdbKey: "0123456789abcdef0123456789abcdef" },
    });
    expect(await handle({ type: "updateSettings", changes: { tmdbKey: "my key" } })).toMatchObject({
      ok: false,
    });

    await handle({ type: "addItem", listId: "movies", title: "Dune" });
    await handle({ type: "addItem", listId: "movies", title: "dune" });
    await handle({ type: "createList", name: "Podcasts", addTitle: "Serial" });
    expect(added).toEqual(["Dune", "Serial"]);
  });

  it("refuses lookups where they are not set up", async () => {
    const { handle } = setup();
    expect(await handle({ type: "lookup", itemId: "x" })).toEqual({
      ok: false,
      error: "Looking up is not available here.",
    });
  });

  it("imports a 1.x backup and reports what it holds", async () => {
    const { handle } = setup();
    const data = {
      version: 3,
      lists: [{ id: "m", name: "Movies" }],
      items: [{ id: "1", listId: "m", title: "Dune" }],
      settings: {},
    };
    expect(await handle({ type: "importState", data })).toEqual({ ok: true, lists: 1, items: 1 });
  });

  it.each([null, "getState", { type: "nope" }, { type: "addItem", listId: 1, title: "x" }])(
    "rejects the malformed request %j",
    async (message) => {
      expect(await setup().handle(message)).toEqual({ ok: false, error: "Unknown request." });
    },
  );

  it("turns storage errors into a failed response instead of throwing", async () => {
    const { handle } = setup({ [STATE_KEY]: { version: 99, lists: [], items: [] } });
    const response = await handle({ type: "getState" });
    expect(response.ok).toBe(false);
  });
});
