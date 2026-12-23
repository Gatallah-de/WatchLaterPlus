import { describe, expect, it } from "vitest";
import { addItem, createList, deleteItems, deleteList } from "../../src/core/ops";
import { defaultState, type State } from "../../src/core/schema";
import { testEnv } from "../helpers";

const env = testEnv();
const base = (): State => defaultState(testEnv());

function withItems(...entries: [listId: string, title: string][]): State {
  let state = base();
  for (const [listId, title] of entries) state = addItem(state, { listId, title }, env).state;
  return state;
}

describe("createList", () => {
  it("adds a list at the end", () => {
    const { state, result } = createList(base(), "  Podcasts ", env);
    expect(result).toMatchObject({ ok: true, list: { name: "Podcasts" } });
    expect(state.lists.map((l) => l.name)).toEqual(["Movies", "Books", "Anime", "Podcasts"]);
  });

  it("accepts names in any script", () => {
    const { result } = createList(base(), "アニメ映画", env);
    expect(result.ok).toBe(true);
  });

  it.each(["", "   ", "\u200B"])("refuses the empty name %j", (name) => {
    const before = base();
    const { state, result } = createList(before, name, env);
    expect(result.ok).toBe(false);
    expect(state).toBe(before);
  });

  it("refuses a name that exists, ignoring case", () => {
    expect(createList(base(), "movies", env).result).toEqual({
      ok: false,
      error: "There is already a list called “movies”.",
    });
  });
});

describe("addItem", () => {
  it("adds the cleaned title at the top", () => {
    const state = withItems(["movies", "Alien"], ["movies", '  "Dune" ']);
    expect(state.items.map((i) => i.title)).toEqual(["Dune", "Alien"]);
  });

  it("does not add a title the list already holds", () => {
    const before = withItems(["movies", "Dune"]);
    const { state, result } = addItem(before, { listId: "movies", title: "DUNE" }, env);
    expect(state).toBe(before);
    expect(result).toMatchObject({ ok: true, added: false, item: { title: "Dune" } });
  });

  it("saves the source page, and keeps the first one when the title is already there", () => {
    const source = { url: "https://example.com/dune", title: "Dune" };
    const first = addItem(base(), { listId: "movies", title: "Dune", source }, env);
    expect(first.state.items[0]?.source).toEqual(source);
    const again = addItem(
      first.state,
      { listId: "movies", title: "dune", source: { url: "https://other.example/" } },
      env,
    );
    expect(again.state).toBe(first.state);
    expect(again.result).toMatchObject({ added: false, item: { source } });
  });

  it("saves no source property when there is none", () => {
    expect(withItems(["movies", "Dune"]).items[0]).not.toHaveProperty("source");
  });

  it("allows the same title in different lists", () => {
    expect(withItems(["movies", "Dune"], ["books", "Dune"]).items).toHaveLength(2);
  });

  it("refuses unknown lists and empty titles", () => {
    expect(addItem(base(), { listId: "nope", title: "Dune" }, env).result.ok).toBe(false);
    expect(addItem(base(), { listId: "movies", title: ' "" ' }, env).result.ok).toBe(false);
  });
});

describe("deleteItems", () => {
  it("deletes the given ids and reports how many", () => {
    const before = withItems(["movies", "A"], ["movies", "B"], ["movies", "C"]);
    const ids = before.items.map((i) => i.id);
    const { state, result } = deleteItems(before, [ids[0] ?? "", ids[2] ?? "", "unknown"]);
    expect(result.deleted).toBe(2);
    expect(state.items.map((i) => i.title)).toEqual(["B"]);
  });

  it("returns the same state when nothing matched", () => {
    const before = withItems(["movies", "A"]);
    expect(deleteItems(before, ["unknown"]).state).toBe(before);
  });
});

describe("deleteList", () => {
  it("deletes a list together with its items", () => {
    const before = withItems(["movies", "A"], ["books", "B"]);
    const { state, result } = deleteList(before, { id: "movies" });
    expect(result).toEqual({ ok: true, deleted: 1, moved: 0 });
    expect(state.lists.map((l) => l.id)).toEqual(["books", "anime"]);
    expect(state.items.map((i) => i.title)).toEqual(["B"]);
  });

  it("can move the items to another list, without duplicating titles there", () => {
    const before = withItems(["movies", "Dune"], ["movies", "Alien"], ["books", "dune"]);
    const { state, result } = deleteList(before, { id: "movies", moveTo: "books" });
    expect(result).toEqual({ ok: true, deleted: 1, moved: 1 });
    expect(state.items.map((i) => [i.listId, i.title])).toEqual([
      ["books", "dune"],
      ["books", "Alien"],
    ]);
  });

  it("refuses to delete the only list", () => {
    let state = base();
    state = deleteList(state, { id: "movies" }).state;
    state = deleteList(state, { id: "books" }).state;
    expect(deleteList(state, { id: "anime" }).result.ok).toBe(false);
  });

  it.each([["nope"], ["movies"]])("refuses to move items to %s", (moveTo) => {
    expect(deleteList(base(), { id: "movies", moveTo }).result.ok).toBe(false);
  });

  it("refuses an unknown list", () => {
    expect(deleteList(base(), { id: "nope" }).result.ok).toBe(false);
  });
});
