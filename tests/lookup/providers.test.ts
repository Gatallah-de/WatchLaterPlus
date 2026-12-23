import { describe, expect, it } from "vitest";
import {
  aniListRequest,
  openLibraryRequest,
  parseAniList,
  parseOpenLibrary,
  parseTmdb,
  tmdbRequest,
} from "../../src/lookup/providers";
import { aniListFrieren, openLibraryDune, tmdbDune } from "./fixtures";

describe("requests", () => {
  it("send only the title (and the person's own TMDB key)", () => {
    const ol = new URL(openLibraryRequest("Dune & Co").url);
    expect(ol.origin + ol.pathname).toBe("https://openlibrary.org/search.json");
    expect(ol.searchParams.get("title")).toBe("Dune & Co");

    const al = aniListRequest("Frieren");
    expect(al.url).toBe("https://graphql.anilist.co");
    expect(JSON.parse(al.init.body as string)).toMatchObject({ variables: { search: "Frieren" } });

    const key = tmdbRequest("Dune", "0123456789abcdef0123456789abcdef");
    expect(new URL(key.url).searchParams.get("api_key")).toBe("0123456789abcdef0123456789abcdef");
    const token = tmdbRequest("Dune", "eyJhbGciOiJIUzI1NiJ9.payload.sig");
    expect(new URL(token.url).searchParams.has("api_key")).toBe(false);
    expect(token.init.headers).toMatchObject({
      Authorization: "Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig",
    });
  });
});

describe("answers", () => {
  it("reads Open Library", () => {
    expect(parseOpenLibrary(openLibraryDune)).toEqual([
      {
        info: {
          provider: "openlibrary",
          id: "/works/OL893415W",
          url: "https://openlibrary.org/works/OL893415W",
          title: "Dune",
          year: 1965,
          creator: "Frank Herbert",
          cover: "https://covers.openlibrary.org/b/id/11481354-M.jpg",
        },
        altTitles: [],
      },
      {
        info: {
          provider: "openlibrary",
          id: "/works/OL15358691W",
          url: "https://openlibrary.org/works/OL15358691W",
          title: "Dune Messiah",
          creator: "Frank Herbert, X",
        },
        altTitles: [],
      },
    ]);
  });

  it("reads AniList, preferring the English title and keeping the others for matching", () => {
    const [first, second] = parseAniList(aniListFrieren);
    expect(first).toEqual({
      info: {
        provider: "anilist",
        id: "154587",
        url: "https://anilist.co/anime/154587",
        title: "Frieren: Beyond Journey’s End",
        year: 2023,
        creator: "MADHOUSE",
        format: "TV",
        cover: "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx154587.jpg",
      },
      altTitles: ["Sousou no Frieren", "葬送のフリーレン", "Frieren at the Funeral"],
    });
    expect(second?.info).toEqual({
      provider: "anilist",
      id: "182255",
      url: "https://anilist.co/anime/182255",
      title: "Sousou no Frieren: Mini",
      format: "ONA",
    });
  });

  it("reads TMDB movies and series, skipping people", () => {
    expect(parseTmdb(tmdbDune).map((c) => c.info)).toEqual([
      {
        provider: "tmdb",
        id: "movie/438631",
        url: "https://www.themoviedb.org/movie/438631",
        title: "Dune",
        year: 2021,
        format: "Movie",
        cover: "https://image.tmdb.org/t/p/w185/d5NXSklXo0qyIYkgV94XAgMIckC.jpg",
      },
      {
        provider: "tmdb",
        id: "tv/90228",
        url: "https://www.themoviedb.org/tv/90228",
        title: "Dune: Prophecy",
        year: 2024,
        format: "TV series",
      },
    ]);
  });

  it.each([null, "error", { docs: "x" }, { data: { Page: null } }, { results: [null, 5] }])(
    "returns nothing for the malformed answer %j",
    (json) => {
      expect([...parseOpenLibrary(json), ...parseAniList(json), ...parseTmdb(json)]).toEqual([]);
    },
  );
});
