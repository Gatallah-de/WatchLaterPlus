import { describe, expect, it } from "vitest";
import { addItem, setListKind } from "../../src/core/ops";
import { defaultState, type State } from "../../src/core/schema";
import { SETTINGS_KEY } from "../../src/core/settings";
import { CACHE_PREFIX, coverKey, createLookup } from "../../src/lookup/service";
import { STATE_KEY, createStore } from "../../src/store/store";
import { memoryArea, testEnv } from "../helpers";
import { aniListFrieren, openLibraryDune, tmdbDune } from "./fixtures";

const DAY = 24 * 60 * 60 * 1000;

function setup(
  items: [listId: string, title: string][],
  answer: (url: string) => Response | Promise<Response> = defaultAnswer,
  settings: Record<string, unknown> = {},
) {
  const env = testEnv();
  let state: State = setListKind(withPodcasts(defaultState(env)), "podcasts", null).state;
  for (const [listId, title] of items) state = addItem(state, { listId, title }, env).state;
  const area = memoryArea({ [STATE_KEY]: state, [SETTINGS_KEY]: settings });
  const store = createStore(area, env);
  const requests: string[] = [];
  let clock = 1_000 * DAY;
  const lookup = createLookup({
    store,
    area,
    fetch: async (url) => {
      requests.push(url);
      return answer(url);
    },
    thumbnail: (image) => Promise.resolve(`data:${image.type};thumb`),
    now: () => clock,
  });
  const idOf = (title: string) => state.items.find((i) => i.title === title)?.id ?? "";
  return {
    lookup,
    area,
    store,
    requests,
    idOf,
    advance: (ms: number) => {
      clock += ms;
    },
  };
}

/** Adds a "Podcasts" list (no kind) so that tests can save to it. */
function withPodcasts(state: State): State {
  return { ...state, lists: [...state.lists, { id: "podcasts", name: "Podcasts", createdAt: 0 }] };
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function defaultAnswer(url: string): Response {
  if (url.startsWith("https://openlibrary.org/")) return json(openLibraryDune);
  if (url.startsWith("https://graphql.anilist.co")) return json(aniListFrieren);
  if (url.startsWith("https://api.themoviedb.org/")) return json(tmdbDune);
  return new Response(new Blob(["png"], { type: "image/png" }));
}

describe("search", () => {
  it("asks the provider for the item's list and caches the answer", async () => {
    const { lookup, requests, idOf, advance } = setup([["books", "Dune"]]);
    const first = await lookup.search(idOf("Dune"));
    expect(first).toMatchObject({
      ok: true,
      candidates: [{ title: "Dune" }, { title: "Dune Messiah" }],
    });
    expect(requests).toHaveLength(1);

    await lookup.search(idOf("Dune"));
    expect(requests).toHaveLength(1); // from the cache
    advance(31 * DAY);
    await lookup.search(idOf("Dune"));
    expect(requests).toHaveLength(2); // the cached answer expired
  });

  it("explains why an item cannot be looked up", async () => {
    const { lookup, idOf } = setup([
      ["podcasts", "Serial"],
      ["movies", "Dune"],
    ]);
    expect(await lookup.search(idOf("Serial"))).toEqual({
      ok: false,
      error: "Choose what this list holds in settings to look its items up.",
    });
    expect(await lookup.search(idOf("Dune"))).toEqual({
      ok: false,
      error: "Add your TMDB key in settings to look up movies and series.",
    });
    expect((await lookup.search("nope")).ok).toBe(false);
  });

  it.each([
    [
      () => Promise.reject(new TypeError("Failed to fetch")),
      "Could not reach Open Library. Check your connection and try again.",
    ],
    [() => json({}, 429), "Open Library is busy. Try again in a minute."],
    [() => json({}, 500), "Open Library answered with an error (500)."],
    [() => new Response("<html>"), "Open Library sent an answer WatchLater+ cannot read."],
  ])("turns network trouble into a message", async (answer, error) => {
    const { lookup, idOf, area } = setup([["books", "Dune"]], answer);
    expect(await lookup.search(idOf("Dune"))).toEqual({ ok: false, error });
    expect([...area.data.keys()].some((k) => k.startsWith(CACHE_PREFIX))).toBe(false);
  });

  it("uses the TMDB key from the settings and reports a refused one", async () => {
    const key = "0123456789abcdef0123456789abcdef";
    const ok = setup([["movies", "Dune"]], defaultAnswer, { tmdbKey: key });
    expect(await ok.lookup.search(ok.idOf("Dune"))).toMatchObject({ ok: true });
    expect(ok.requests[0]).toContain(`api_key=${key}`);

    const refused = setup([["movies", "Dune"]], () => json({}, 401), { tmdbKey: key });
    expect(await refused.lookup.search(refused.idOf("Dune"))).toEqual({
      ok: false,
      error: "TMDB refused the key. Check it in settings.",
    });
  });
});

describe("choose", () => {
  it("applies the details and keeps a copy of the cover", async () => {
    const { lookup, idOf, area, store } = setup([["books", "Dune"]]);
    const search = await lookup.search(idOf("Dune"));
    const info = search.ok ? search.candidates[0] : undefined;
    if (!info) throw new Error("no candidate");
    expect(await lookup.choose(idOf("Dune"), info)).toMatchObject({ ok: true, item: { info } });
    expect(area.data.get(coverKey(info))).toBe("data:image/png;thumb");
    expect((await store.read()).items[0]?.info).toEqual(info);
  });

  it("keeps the details when the cover cannot be fetched", async () => {
    const { lookup, idOf, area } = setup([["books", "Dune"]], (url) =>
      url.includes("covers.") ? new Response("nope", { status: 404 }) : defaultAnswer(url),
    );
    const search = await lookup.search(idOf("Dune"));
    const info = search.ok ? search.candidates[0] : undefined;
    if (!info) throw new Error("no candidate");
    expect((await lookup.choose(idOf("Dune"), info)).ok).toBe(true);
    expect(area.data.has(coverKey(info))).toBe(false);
  });
});

describe("auto", () => {
  it("applies only exact title matches, also with another known title", async () => {
    const { lookup, idOf, store } = setup([
      ["books", "dune"],
      ["books", "Dune Chronicles"],
      ["anime", "Sousou no Frieren"],
      ["podcasts", "Serial"],
    ]);
    const ids = ["dune", "Dune Chronicles", "Sousou no Frieren", "Serial"].map(idOf);
    expect(await lookup.auto(ids)).toEqual({
      ok: true,
      found: 2,
      notFound: 1,
      skipped: 1,
      failed: 0,
    });
    const items = (await store.read()).items;
    expect(items.map((i) => [i.title, i.info?.title])).toEqual([
      ["Serial", undefined],
      ["Sousou no Frieren", "Frieren: Beyond Journey’s End"],
      ["Dune Chronicles", undefined],
      ["dune", "Dune"],
    ]);
    // Already looked up: skipped without asking again.
    expect(await lookup.auto([idOf("dune")])).toEqual({
      ok: true,
      found: 0,
      notFound: 0,
      skipped: 1,
      failed: 0,
    });
  });

  it("carries on past a service that fails, skipping its other items", async () => {
    const { lookup, idOf, requests, store } = setup([
      ["movies", "Heat"],
      ["movies", "Alien"],
      ["books", "Dune"],
    ]);
    expect(await lookup.auto([idOf("Heat"), idOf("Alien"), idOf("Dune")])).toEqual({
      ok: true,
      found: 1,
      notFound: 0,
      skipped: 0,
      failed: 2,
      error: "Add your TMDB key in settings to look up movies and series.",
    });
    expect(requests.filter((u) => u.includes("themoviedb"))).toEqual([]);
    expect((await store.read()).items.find((i) => i.title === "Dune")?.info?.title).toBe("Dune");
  });

  it("looks up new items only when the setting is on", async () => {
    const off = setup([["books", "Dune"]]);
    const [item] = (await off.store.read()).items;
    if (!item) throw new Error("no item");
    await off.lookup.onItemAdded(item);
    expect(off.requests).toEqual([]);

    const on = setup([["books", "Dune"]], defaultAnswer, { autoLookup: true });
    await on.lookup.onItemAdded(item);
    expect((await on.store.read()).items[0]?.info?.title).toBe("Dune");
  });
});

describe("cleanUp", () => {
  it("removes stale answers and covers no item uses", async () => {
    const { lookup, idOf, area, advance } = setup([["books", "Dune"]]);
    await lookup.auto([idOf("Dune")]);
    area.data.set("cover:openlibrary:/works/gone", "data:x");
    area.data.set(`${CACHE_PREFIX}openlibrary:old`, { at: 0, candidates: [] });
    advance(DAY);
    expect(await lookup.cleanUp(Object.fromEntries(area.data))).toBe(2);
    expect([...area.data.keys()].sort()).toEqual([
      "cover:openlibrary:/works/OL893415W",
      `${CACHE_PREFIX}openlibrary:dune`,
      SETTINGS_KEY,
      STATE_KEY,
    ]);
  });
});
