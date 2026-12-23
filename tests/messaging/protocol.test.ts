import { describe, expect, it } from "vitest";
import { parseRequest } from "../../src/messaging/protocol";

describe("parseRequest", () => {
  it.each([
    { type: "getState" },
    { type: "createList", name: "A" },
    { type: "createList", name: "A", addTitle: "T" },
    { type: "addItem", listId: "l", title: "T" },
    { type: "deleteItems", ids: ["a", "b"] },
    { type: "deleteList", id: "l" },
    { type: "deleteList", id: "l", moveTo: "m" },
    { type: "importState", data: { lists: [] } },
  ])("accepts %j", (request) => {
    expect(parseRequest(request)).toEqual(request);
  });

  it("drops unknown extra fields", () => {
    expect(parseRequest({ type: "getState", evil: true })).toEqual({ type: "getState" });
  });

  it.each([
    undefined,
    "getState",
    { type: "createList" },
    { type: "createList", name: "A", addTitle: 5 },
    { type: "addItem", listId: "l" },
    { type: "deleteItems", ids: "a" },
    { type: "deleteItems", ids: ["a", 1] },
    { type: "deleteList", id: "l", moveTo: null },
    { type: "importState" },
    { type: "dropDatabase" },
  ])("rejects %j", (message) => {
    expect(parseRequest(message)).toBeNull();
  });
});
