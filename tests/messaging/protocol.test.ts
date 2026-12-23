import { describe, expect, it } from "vitest";
import { parseRequest } from "../../src/messaging/protocol";

describe("parseRequest", () => {
  it.each([
    { type: "getState" },
    { type: "createList", name: "A" },
    { type: "createList", name: "A", addTitle: "T" },
    { type: "addItem", listId: "l", title: "T" },
    { type: "deleteItems", ids: ["a", "b"] },
    { type: "updateItems", ids: ["a"], changes: { status: "done", rating: null } },
    { type: "updateItems", ids: ["a", "b"], changes: { addTags: ["x"], removeTags: ["y"] } },
    { type: "updateItems", ids: ["a"], changes: { title: "T", notes: "N", tags: [] } },
    { type: "moveItems", ids: ["a"], listId: "l" },
    { type: "restoreItems", items: [{ id: "a", listId: "l", title: "T", createdAt: 1 }] },
    { type: "setListKind", id: "l", kind: "book" },
    { type: "setListKind", id: "l", kind: null },
    { type: "setInfo", itemId: "a", info: null },
    {
      type: "setInfo",
      itemId: "a",
      info: {
        provider: "tmdb",
        id: "movie/438631",
        url: "https://www.themoviedb.org/movie/438631",
        title: "Dune",
      },
    },
    { type: "lookup", itemId: "a" },
    { type: "autoLookup", ids: ["a", "b"] },
    { type: "getSettings" },
    { type: "updateSettings", changes: { autoLookup: true } },
    { type: "updateSettings", changes: { tmdbKey: "" } },
    { type: "deleteList", id: "l" },
    { type: "deleteList", id: "l", moveTo: "m" },
    { type: "importState", data: { lists: [] } },
  ])("accepts %j", (request) => {
    expect(parseRequest(request)).toEqual(request);
  });

  it("keeps a valid source and drops an unusable one without refusing the request", () => {
    const source = { url: "https://example.com/", title: "Example" };
    expect(parseRequest({ type: "addItem", listId: "l", title: "T", source })).toEqual({
      type: "addItem",
      listId: "l",
      title: "T",
      source,
    });
    expect(
      parseRequest({
        type: "createList",
        name: "A",
        addTitle: "T",
        source: { url: "chrome://newtab" },
      }),
    ).toEqual({ type: "createList", name: "A", addTitle: "T" });
  });

  it("drops unknown extra fields", () => {
    expect(parseRequest({ type: "getState", evil: true })).toEqual({ type: "getState" });
    expect(
      parseRequest({ type: "updateItems", ids: ["a"], changes: { status: "done", listId: "x" } }),
    ).toEqual({ type: "updateItems", ids: ["a"], changes: { status: "done" } });
  });

  it("cleans restored items like stored ones", () => {
    const item = {
      id: "a",
      listId: "l",
      title: ' "Dune" ',
      createdAt: 1,
      status: "planned",
      rating: 9,
      tags: ["Sci-Fi", 3],
      source: { url: "javascript:alert(1)" },
    };
    expect(parseRequest({ type: "restoreItems", items: [item] })).toEqual({
      type: "restoreItems",
      items: [{ id: "a", listId: "l", title: "Dune", createdAt: 1, tags: ["sci-fi"] }],
    });
  });

  it.each([
    undefined,
    "getState",
    { type: "createList" },
    { type: "createList", name: "A", addTitle: 5 },
    { type: "addItem", listId: "l" },
    { type: "deleteItems", ids: "a" },
    { type: "deleteItems", ids: ["a", 1] },
    { type: "updateItems", ids: ["a"] },
    { type: "updateItems", ids: ["a"], changes: { status: "watching" } },
    { type: "updateItems", ids: ["a"], changes: { rating: 6 } },
    { type: "updateItems", ids: ["a"], changes: { rating: 2.5 } },
    { type: "updateItems", ids: ["a"], changes: { tags: "x" } },
    { type: "updateItems", ids: ["a"], changes: { notes: 1 } },
    { type: "moveItems", ids: ["a"] },
    { type: "restoreItems", items: [{ id: "a", listId: "l", title: "T" }] },
    { type: "restoreItems", items: [{ id: "", listId: "l", title: "T", createdAt: 1 }] },
    { type: "restoreItems", items: "all" },
    { type: "setListKind", id: "l", kind: "podcast" },
    { type: "setListKind", id: "l" },
    { type: "setInfo", itemId: "a" },
    {
      type: "setInfo",
      itemId: "a",
      info: { provider: "tmdb", id: "1", url: "javascript:alert(1)", title: "x" },
    },
    { type: "lookup" },
    { type: "autoLookup", ids: "a" },
    { type: "updateSettings" },
    { type: "updateSettings", changes: { autoLookup: "yes" } },
    { type: "updateSettings", changes: { tmdbKey: 5 } },
    { type: "deleteList", id: "l", moveTo: null },
    { type: "importState" },
    { type: "dropDatabase" },
  ])("rejects %j", (message) => {
    expect(parseRequest(message)).toBeNull();
  });
});
