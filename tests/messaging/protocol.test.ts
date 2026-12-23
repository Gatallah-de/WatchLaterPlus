import { describe, expect, it } from "vitest";
import { parseRequest } from "../../src/messaging/protocol";

describe("parseRequest", () => {
  it.each([
    { type: "getState" },
    { type: "createList", name: "A" },
    { type: "createList", name: "A", addTitle: "T" },
    { type: "addItem", listId: "l", title: "T" },
    { type: "deleteItems", ids: ["a", "b"] },
    { type: "updateItems", ids: ["a"], details: { status: "done", rating: null } },
    { type: "updateItems", ids: ["a", "b"], details: { addTags: ["x"], removeTags: ["y"] } },
    { type: "updateItems", ids: ["a"], details: { title: "T", notes: "N", tags: [] } },
    { type: "moveItems", ids: ["a"], listId: "l" },
    { type: "restoreItems", items: [{ id: "a", listId: "l", title: "T", createdAt: 1 }] },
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
      parseRequest({ type: "updateItems", ids: ["a"], details: { status: "done", listId: "x" } }),
    ).toEqual({ type: "updateItems", ids: ["a"], details: { status: "done" } });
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
    { type: "updateItems", ids: ["a"], details: { status: "watching" } },
    { type: "updateItems", ids: ["a"], details: { rating: 6 } },
    { type: "updateItems", ids: ["a"], details: { rating: 2.5 } },
    { type: "updateItems", ids: ["a"], details: { tags: "x" } },
    { type: "updateItems", ids: ["a"], details: { notes: 1 } },
    { type: "moveItems", ids: ["a"] },
    { type: "restoreItems", items: [{ id: "a", listId: "l", title: "T" }] },
    { type: "restoreItems", items: [{ id: "", listId: "l", title: "T", createdAt: 1 }] },
    { type: "restoreItems", items: "all" },
    { type: "deleteList", id: "l", moveTo: null },
    { type: "importState" },
    { type: "dropDatabase" },
  ])("rejects %j", (message) => {
    expect(parseRequest(message)).toBeNull();
  });
});
