import { describe, expect, it } from "vitest";
import { EMPTY_QUERY, allTags, fold, queryItems, statusCounts } from "../../src/core/query";
import { STATE_VERSION, type State } from "../../src/core/schema";

const state: State = {
  version: STATE_VERSION,
  lists: [
    { id: "m", name: "Movies", createdAt: 0 },
    { id: "a", name: "Anime", createdAt: 0 },
  ],
  items: [
    {
      id: "4",
      listId: "a",
      title: "Pokémon",
      createdAt: 4,
      status: "inProgress",
      tags: ["kids", "rewatch"],
    },
    {
      id: "3",
      listId: "m",
      title: "Heat",
      createdAt: 3,
      rating: 4,
      source: { url: "https://www.imdb.com/title/tt0113277/", title: "Heat (1995)" },
    },
    { id: "2", listId: "m", title: "alien", createdAt: 2, status: "done", rating: 5 },
    {
      id: "1",
      listId: "m",
      title: "Dune 2",
      createdAt: 1,
      notes: "See it in IMAX",
      tags: ["sci-fi"],
      info: {
        provider: "tmdb",
        id: "movie/693134",
        url: "https://www.themoviedb.org/movie/693134",
        title: "Dune: Part Two",
        year: 2024,
        creator: "Denis Villeneuve",
      },
    },
  ],
};

const titles = (query: Partial<typeof EMPTY_QUERY>) =>
  queryItems(state, { ...EMPTY_QUERY, ...query }).map((i) => i.title);

describe("queryItems", () => {
  it("returns everything newest first by default", () => {
    expect(titles({})).toEqual(["Pokémon", "Heat", "alien", "Dune 2"]);
  });

  it("filters by list, status and tag", () => {
    expect(titles({ listId: "m" })).toEqual(["Heat", "alien", "Dune 2"]);
    expect(titles({ status: "planned" })).toEqual(["Heat", "Dune 2"]);
    expect(titles({ status: "done", listId: "a" })).toEqual([]);
    expect(titles({ tag: "rewatch" })).toEqual(["Pokémon"]);
  });

  it("searches title, notes, tags and source, ignoring case and accents", () => {
    expect(titles({ text: "pokemon" })).toEqual(["Pokémon"]);
    expect(titles({ text: "imax" })).toEqual(["Dune 2"]);
    expect(titles({ text: "SCI" })).toEqual(["Dune 2"]);
    expect(titles({ text: "imdb 1995" })).toEqual(["Heat"]);
    expect(titles({ text: "imdb alien" })).toEqual([]);
    expect(titles({ text: "villeneuve 2024" })).toEqual(["Dune 2"]);
    expect(titles({ text: "   " })).toHaveLength(4);
  });

  it("sorts by age, title and rating", () => {
    expect(titles({ sort: "oldest" })).toEqual(["Dune 2", "alien", "Heat", "Pokémon"]);
    expect(titles({ sort: "title" })).toEqual(["alien", "Dune 2", "Heat", "Pokémon"]);
    expect(titles({ sort: "rating" })).toEqual(["alien", "Heat", "Pokémon", "Dune 2"]);
  });
});

describe("summaries", () => {
  it("counts items per status, optionally in one list", () => {
    expect(statusCounts(state)).toEqual({ all: 4, planned: 2, inProgress: 1, done: 1 });
    expect(statusCounts(state, "a")).toEqual({ all: 1, planned: 0, inProgress: 1, done: 0 });
  });

  it("lists the tags in use alphabetically", () => {
    expect(allTags(state)).toEqual(["kids", "rewatch", "sci-fi"]);
  });

  it("folds accents and case", () => {
    expect(fold("Amélie ÉTÉ")).toBe("amelie ete");
  });
});
