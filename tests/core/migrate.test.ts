import { describe, expect, it } from "vitest";
import { migrate } from "../../src/core/migrate";
import { STATE_VERSION, type State } from "../../src/core/schema";
import { testEnv } from "../helpers";

function migrated(raw: unknown): State {
  const result = migrate(raw, testEnv());
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

/** A backup as the 1.x extension exported it. */
const v3Backup = {
  version: 3,
  lists: [
    { id: "movies", name: "Movies", createdAt: 1 },
    { id: "books", name: "Books", createdAt: 2 },
  ],
  items: [
    { id: "a1", listId: "movies", title: "Dune", createdAt: 10 },
    { id: "a2", listId: "books", title: "Dune", createdAt: 11 },
  ],
  settings: {},
};

describe("migrate", () => {
  it("reads a 1.x backup unchanged apart from the version, settings and guessed list kinds", () => {
    const state = migrated(v3Backup);
    expect(state).toEqual({
      version: STATE_VERSION,
      lists: [
        { ...v3Backup.lists[0], kind: "movie" },
        { ...v3Backup.lists[1], kind: "book" },
      ],
      items: v3Backup.items,
    });
  });

  it("guesses list kinds only for data from before version 7", () => {
    const lists = [
      { id: "a", name: "Anime to watch" },
      { id: "b", name: "Podcasts" },
      { id: "c", name: "Films", kind: "book" },
      { id: "d", name: "To read", kind: "podcast" },
    ];
    expect(migrated({ version: 6, lists }).lists.map((l) => l.kind)).toEqual([
      "anime",
      undefined,
      "book",
      "book",
    ]);
    expect(migrated({ version: 7, lists }).lists.map((l) => l.kind)).toEqual([
      undefined,
      undefined,
      "book",
      undefined,
    ]);
  });

  it("leaves valid current data exactly as it is", () => {
    const state = migrated(v3Backup);
    expect(migrated(state)).toEqual(state);
  });

  it.each([null, 42, "text", [], {}, { foo: 1 }])("refuses %j", (raw) => {
    expect(migrate(raw, testEnv())).toEqual({ ok: false, error: "This is not WatchLater+ data." });
  });

  it("refuses data from a newer version", () => {
    const result = migrate({ ...v3Backup, version: STATE_VERSION + 1 }, testEnv());
    expect(result.ok).toBe(false);
  });

  it("creates the default lists when there are none, and moves items into the first", () => {
    const state = migrated({ items: [{ id: "x", listId: "gone", title: "Dune", createdAt: 5 }] });
    expect(state.lists.map((l) => l.id)).toEqual(["movies", "books", "anime"]);
    expect(state.items).toEqual([{ id: "x", listId: "movies", title: "Dune", createdAt: 5 }]);
  });

  it("gives repeated and missing list ids new unique ids", () => {
    const state = migrated({
      lists: [{ id: "a", name: "A" }, { id: "a", name: "B" }, { name: "C" }, { id: 7, name: "D" }],
    });
    expect(state.lists.map((l) => l.id)).toEqual(["a", "a-1", "id-1", "7"]);
  });

  it("names unnamed lists and cleans names", () => {
    const state = migrated({
      lists: [
        { id: "a", name: "  " },
        { id: "b", name: " To  watch " },
      ],
    });
    expect(state.lists.map((l) => l.name)).toEqual(["Untitled list", "To watch"]);
  });

  it("drops empty titles and titles a list already holds, and keeps the rest in order", () => {
    const state = migrated({
      lists: [{ id: "m", name: "M" }],
      items: [
        { id: "1", listId: "m", title: '"Dune"' },
        { id: "2", listId: "m", title: "  " },
        { id: "3", listId: "m", title: "DUNE" },
        { id: "4", listId: "m", title: "Alien" },
        null,
        "junk",
      ],
    });
    expect(state.items.map((i) => [i.id, i.title])).toEqual([
      ["1", "Dune"],
      ["4", "Alien"],
    ]);
  });

  it("replaces missing and repeated item ids", () => {
    const state = migrated({
      lists: [{ id: "m", name: "M" }],
      items: [
        { id: "1", listId: "m", title: "A" },
        { id: "1", listId: "m", title: "B" },
        { listId: "m", title: "C" },
      ],
    });
    expect(state.items.map((i) => i.id)).toEqual(["1", "id-1", "id-2"]);
  });

  it("keeps a valid source and drops an unusable one, keeping the item", () => {
    const state = migrated({
      version: 4,
      lists: [{ id: "m", name: "M" }],
      items: [
        {
          id: "1",
          listId: "m",
          title: "A",
          source: { url: "https://example.com/a", title: "Page" },
        },
        { id: "2", listId: "m", title: "B", source: { url: "javascript:alert(1)" } },
        { id: "3", listId: "m", title: "C", source: "https://example.com" },
      ],
    });
    expect(state.items.map((i) => i.source)).toEqual([
      { url: "https://example.com/a", title: "Page" },
      undefined,
      undefined,
    ]);
    expect(state.items[1]).not.toHaveProperty("source");
  });

  it("keeps valid details from version 6, drops invalid ones and leaves out defaults", () => {
    const state = migrated({
      version: 6,
      lists: [{ id: "m", name: "M" }],
      items: [
        {
          tags: ["Sci-Fi", "sci-fi", 5],
          notes: "  Seen  it\n",
          rating: 4,
          status: "done",
          title: "A",
          listId: "m",
          id: "1",
          createdAt: 1,
        },
        { id: "2", listId: "m", title: "B", createdAt: 2, status: "planned", rating: 0 },
        { id: "3", listId: "m", title: "C", createdAt: 3, status: "dropped", rating: 4.5 },
        { id: "4", listId: "m", title: "D", createdAt: 4, notes: " ", tags: [" "] },
      ],
    });
    // Same key order whatever the input's order, so the store can compare JSON.
    expect(JSON.stringify(state.items[0])).toBe(
      JSON.stringify({
        id: "1",
        listId: "m",
        title: "A",
        createdAt: 1,
        status: "done",
        rating: 4,
        notes: "Seen it",
        tags: ["sci-fi"],
      }),
    );
    expect(state.items.slice(1)).toEqual([
      { id: "2", listId: "m", title: "B", createdAt: 2 },
      { id: "3", listId: "m", title: "C", createdAt: 3 },
      { id: "4", listId: "m", title: "D", createdAt: 4 },
    ]);
  });

  it("keeps valid looked-up info and drops info with links off the provider's site", () => {
    const info = {
      provider: "openlibrary",
      id: "/works/OL893415W",
      url: "https://openlibrary.org/works/OL893415W",
      title: "Dune",
      year: 1965,
      creator: "Frank Herbert",
      cover: "https://covers.openlibrary.org/b/id/11481354-M.jpg",
    };
    const state = migrated({
      version: 7,
      lists: [{ id: "m", name: "M" }],
      items: [
        { id: "1", listId: "m", title: "A", createdAt: 1, info },
        {
          id: "2",
          listId: "m",
          title: "B",
          createdAt: 2,
          info: { ...info, url: "https://evil.example/" },
        },
        {
          id: "3",
          listId: "m",
          title: "C",
          createdAt: 3,
          info: { ...info, cover: "https://evil.example/x.jpg", year: 12 },
        },
      ],
    });
    expect(state.items.map((i) => i.info)).toEqual([
      info,
      undefined,
      {
        provider: "openlibrary",
        id: info.id,
        url: info.url,
        title: "Dune",
        creator: "Frank Herbert",
      },
    ]);
  });

  it("replaces invalid timestamps with the current time", () => {
    const state = migrated({
      lists: [{ id: "m", name: "M", createdAt: "yesterday" }],
      items: [{ id: "1", listId: "m", title: "A", createdAt: -5 }],
    });
    expect(state.lists[0]?.createdAt).toBe(1_700_000_000_000);
    expect(state.items[0]?.createdAt).toBe(1_700_000_000_001);
  });
});
