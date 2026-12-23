import { describe, expect, it } from "vitest";
import {
  addItem,
  createList,
  deleteItems,
  deleteList,
  moveItems,
  restoreItems,
  setInfo,
  setListKind,
  updateItems,
} from "../../src/core/ops";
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

  it("guesses what the list holds from its name", () => {
    expect(createList(base(), "Films to see", env).result).toMatchObject({
      list: { kind: "movie" },
    });
    expect(createList(base(), "Podcasts", env).result).not.toHaveProperty("list.kind");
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
    expect(result.items.map((i) => i.title)).toEqual(["C", "A"]);
    expect(state.items.map((i) => i.title)).toEqual(["B"]);
  });

  it("returns the same state when nothing matched", () => {
    const before = withItems(["movies", "A"]);
    expect(deleteItems(before, ["unknown"]).state).toBe(before);
  });
});

/** The ids of a state's items by title. */
function idsOf(state: State, ...titles: string[]): string[] {
  return titles.map((t) => state.items.find((i) => i.title === t)?.id ?? "missing");
}

describe("updateItems", () => {
  it("sets status, rating, notes and tags, leaving defaults out", () => {
    const before = withItems(["movies", "Dune"]);
    const [id = ""] = idsOf(before, "Dune");
    const set = updateItems(before, [id], {
      status: "done",
      rating: 5,
      notes: " Loved it ",
      tags: ["Sci-Fi", "sci-fi"],
    });
    expect(set.result).toMatchObject({ ok: true, updated: 1, before: [before.items[0]] });
    expect(set.state.items[0]).toMatchObject({
      status: "done",
      rating: 5,
      notes: "Loved it",
      tags: ["sci-fi"],
    });

    const cleared = updateItems(set.state, [id], {
      status: "planned",
      rating: null,
      notes: "",
      tags: [],
    });
    expect(cleared.state.items[0]).toEqual(before.items[0]);
  });

  it("adds and removes tags on several items at once", () => {
    let state = withItems(["movies", "A"], ["movies", "B"]);
    const ids = idsOf(state, "A", "B");
    state = updateItems(state, ids.slice(0, 1), { tags: ["old", "keep"] }).state;
    const { state: next, result } = updateItems(state, ids, {
      addTags: ["New"],
      removeTags: ["OLD"],
    });
    expect(result).toMatchObject({ ok: true, updated: 2 });
    expect(next.items.map((i) => [i.title, i.tags])).toEqual([
      ["B", ["new"]],
      ["A", ["keep", "new"]],
    ]);
  });

  it("returns the same state and counts nothing when nothing changes", () => {
    const before = withItems(["movies", "A"]);
    const { state, result } = updateItems(before, [...idsOf(before, "A"), "unknown"], {
      status: "planned",
      removeTags: ["x"],
    });
    expect(state).toBe(before);
    expect(result).toEqual({ ok: true, updated: 0, before: [] });
  });

  it("renames one item, refusing a title its list already holds", () => {
    const before = withItems(["movies", "Dune"], ["movies", "Alien"]);
    const [dune = "", alien = ""] = idsOf(before, "Dune", "Alien");
    expect(updateItems(before, [dune], { title: ' "Dune: Part One" ' }).state.items[1]?.title).toBe(
      "Dune: Part One",
    );
    expect(updateItems(before, [dune], { title: "DUNE" }).result).toMatchObject({ ok: true });
    expect(updateItems(before, [dune], { title: "alien" }).result).toEqual({
      ok: false,
      error: "“alien” is already in this list.",
    });
    expect(updateItems(before, [dune], { title: " " }).result.ok).toBe(false);
    expect(updateItems(before, [dune, alien], { title: "X" }).result.ok).toBe(false);
  });
});

describe("moveItems", () => {
  it("moves items, skipping titles the target list already holds", () => {
    const before = withItems(
      ["movies", "Dune"],
      ["movies", "Alien"],
      ["books", "dune"],
      ["books", "Emma"],
    );
    const ids = idsOf(before, "Dune", "Alien", "Emma");
    const { state, result } = moveItems(before, ids, "books");
    expect(result).toMatchObject({ ok: true, moved: 1, skipped: 1 });
    if (result.ok) expect(result.before.map((i) => i.title)).toEqual(["Alien"]);
    expect(state.items.map((i) => [i.listId, i.title])).toEqual([
      ["books", "Emma"],
      ["books", "dune"],
      ["books", "Alien"],
      ["movies", "Dune"],
    ]);
  });

  it("does not move two items with the same title into one list", () => {
    const before = withItems(["movies", "Dune"], ["books", "Dune"]);
    const { result } = moveItems(
      before,
      idsOf(before, "Dune").concat(before.items.map((i) => i.id)),
      "anime",
    );
    expect(result).toMatchObject({ ok: true, moved: 1, skipped: 1 });
  });

  it("refuses an unknown list and leaves the state alone when nothing moves", () => {
    const before = withItems(["movies", "Dune"]);
    expect(moveItems(before, idsOf(before, "Dune"), "nope").result.ok).toBe(false);
    expect(moveItems(before, idsOf(before, "Dune"), "movies").state).toBe(before);
  });
});

describe("restoreItems", () => {
  it("undoes a delete, putting items back where their dates belong", () => {
    const before = withItems(["movies", "A"], ["movies", "B"], ["movies", "C"]);
    const deleted = deleteItems(before, idsOf(before, "A", "C"));
    const { state, result } = restoreItems(deleted.state, deleted.result.items);
    expect(result).toEqual({ restored: 2, skipped: 0 });
    expect(state.items).toEqual(before.items);
  });

  it("undoes an update and a move", () => {
    const before = withItems(["movies", "A"], ["movies", "B"]);
    const ids = idsOf(before, "A", "B");
    const updated = updateItems(before, ids, { status: "done", addTags: ["x"] });
    if (!updated.result.ok) throw new Error(updated.result.error);
    expect(restoreItems(updated.state, updated.result.before).state.items).toEqual(before.items);

    const moved = moveItems(before, ids, "books");
    if (!moved.result.ok) throw new Error(moved.result.error);
    expect(restoreItems(moved.state, moved.result.before).state.items).toEqual(before.items);
  });

  it("skips items whose list is gone or whose title is taken again", () => {
    const before = withItems(["movies", "Dune"], ["books", "Emma"]);
    const deleted = deleteItems(
      before,
      before.items.map((i) => i.id),
    );
    let state = deleteList(deleted.state, { id: "books" }).state;
    state = addItem(state, { listId: "movies", title: "dune" }, env).state;
    const { state: next, result } = restoreItems(state, deleted.result.items);
    expect(result).toEqual({ restored: 0, skipped: 2 });
    expect(next).toBe(state);
  });
});

describe("setListKind", () => {
  it("sets and clears what a list holds", () => {
    const cleared = setListKind(base(), "movies", null);
    expect(cleared.state.lists[0]).toEqual({
      id: "movies",
      name: "Movies",
      createdAt: expect.any(Number) as number,
    });
    const set = setListKind(cleared.state, "movies", "anime");
    expect(set.state.lists[0]?.kind).toBe("anime");
    expect(setListKind(set.state, "movies", "anime").state).toBe(set.state);
    expect(setListKind(base(), "nope", "book").result.ok).toBe(false);
  });
});

describe("setInfo", () => {
  const info = {
    provider: "anilist",
    id: "154587",
    url: "https://anilist.co/anime/154587",
    title: "Frieren: Beyond Journey’s End",
    year: 2023,
  } as const;

  it("sets and removes details, returning the item as it was for undo", () => {
    const before = withItems(["anime", "Frieren"]);
    const [id = ""] = idsOf(before, "Frieren");
    const set = setInfo(before, id, info);
    expect(set.result).toMatchObject({ ok: true, item: { info }, before: [before.items[0]] });
    const removed = setInfo(set.state, id, null);
    expect(removed.state.items[0]).toEqual(before.items[0]);
    expect(setInfo(before, id, null).state).toBe(before);
    expect(setInfo(before, "nope", info).result.ok).toBe(false);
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
