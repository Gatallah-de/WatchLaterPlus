import { describe, expect, it } from "vitest";
import { addItem, createList } from "../../src/core/ops";
import { STATE_VERSION, type State } from "../../src/core/schema";
import { LEGACY_KEY, STATE_KEY, UnreadableStateError, createStore } from "../../src/store/store";
import { memoryArea, testEnv } from "../helpers";

const legacyState = {
  version: 3,
  lists: [{ id: "movies", name: "Movies", createdAt: 1 }],
  items: [{ id: "a", listId: "movies", title: "Dune", createdAt: 2 }],
  settings: {},
};

describe("store", () => {
  it("starts with the default lists and saves them", async () => {
    const area = memoryArea();
    const state = await createStore(area, testEnv()).read();
    expect(state.lists.map((l) => l.name)).toEqual(["Movies", "Books", "Anime"]);
    expect(area.data.get(STATE_KEY)).toEqual(state);
  });

  it("moves 1.x data to the new key and removes the old key afterwards", async () => {
    const area = memoryArea({ [LEGACY_KEY]: legacyState });
    const state = await createStore(area, testEnv()).read();
    expect(state.items.map((i) => i.title)).toEqual(["Dune"]);
    expect(area.data.get(STATE_KEY)).toEqual(state);
    expect(area.data.has(LEGACY_KEY)).toBe(false);
  });

  it("keeps unreadable 1.x data and starts fresh", async () => {
    const area = memoryArea({ [LEGACY_KEY]: "corrupt" });
    const state = await createStore(area, testEnv()).read();
    expect(state.items).toEqual([]);
    expect(area.data.get(LEGACY_KEY)).toBe("corrupt");
  });

  it("does not write when the stored state is already valid", async () => {
    const area = memoryArea();
    const store = createStore(area, testEnv());
    await store.read();
    const writes = area.writes;
    await store.read();
    await store.update((state) => ({ state, result: null }));
    expect(area.writes).toBe(writes);
  });

  it("refuses and keeps data written by a newer version", async () => {
    const newer = { version: STATE_VERSION + 1, lists: [], items: [] };
    const area = memoryArea({ [STATE_KEY]: newer });
    const store = createStore(area, testEnv());
    await expect(store.read()).rejects.toBeInstanceOf(UnreadableStateError);
    expect(area.data.get(STATE_KEY)).toEqual(newer);
  });

  it("keeps working after a change throws", async () => {
    const store = createStore(memoryArea(), testEnv());
    await expect(
      store.update(() => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    await expect(store.read()).resolves.toBeDefined();
  });

  describe("simultaneous changes", () => {
    const titles = Array.from({ length: 20 }, (_, i) => `Show ${i + 1}`);

    it("control: without the queue, overlapping read-modify-write loses saves", async () => {
      const area = memoryArea();
      const env = testEnv();
      await createStore(area, env).read();
      await Promise.all(
        titles.map(async (title) => {
          const state = (await area.get(STATE_KEY))[STATE_KEY] as State;
          await area.set({ [STATE_KEY]: addItem(state, { listId: "anime", title }, env).state });
        }),
      );
      expect((area.data.get(STATE_KEY) as State).items.length).toBeLessThan(titles.length);
    });

    it("keeps every one of 20 simultaneous saves, in order", async () => {
      const env = testEnv();
      const store = createStore(memoryArea(), env);
      const results = await Promise.all(
        titles.map((title) => store.update((s) => addItem(s, { listId: "anime", title }, env))),
      );
      expect(results.every((r) => r.ok && r.added)).toBe(true);
      const state = await store.read();
      expect(state.items.map((i) => i.title)).toEqual([...titles].reverse());
    });

    it("never creates two lists with the same name", async () => {
      const env = testEnv();
      const store = createStore(memoryArea(), env);
      const results = await Promise.all(
        [1, 2, 3].map(() => store.update((s) => createList(s, "Podcasts", env))),
      );
      expect(results.filter((r) => r.ok)).toHaveLength(1);
    });
  });

  describe("replace", () => {
    it("imports a 1.x backup", async () => {
      const store = createStore(memoryArea(), testEnv());
      const result = await store.replace(legacyState);
      expect(result.ok).toBe(true);
      expect((await store.read()).items.map((i) => i.title)).toEqual(["Dune"]);
    });

    it("keeps the current data when the file is not a backup", async () => {
      const env = testEnv();
      const store = createStore(memoryArea(), env);
      await store.update((s) => addItem(s, { listId: "movies", title: "Alien" }, env));
      expect((await store.replace({ hello: "world" })).ok).toBe(false);
      expect((await store.read()).items.map((i) => i.title)).toEqual(["Alien"]);
    });
  });
});
