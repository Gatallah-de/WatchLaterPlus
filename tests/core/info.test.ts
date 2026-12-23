import { describe, expect, it } from "vitest";
import { guessKind, infoLine, parseInfo } from "../../src/core/info";

const base = {
  provider: "tmdb",
  id: "tv/1396",
  url: "https://www.themoviedb.org/tv/1396",
  title: "Breaking Bad",
};

describe("parseInfo", () => {
  it("keeps the fields that are valid", () => {
    expect(
      parseInfo({
        ...base,
        year: 2008,
        format: "TV series",
        cover: "https://image.tmdb.org/t/p/w185/ggFHVNu6YYI5L9pCfOacjizRGt.jpg",
        extra: "dropped",
      }),
    ).toEqual({
      ...base,
      year: 2008,
      format: "TV series",
      cover: "https://image.tmdb.org/t/p/w185/ggFHVNu6YYI5L9pCfOacjizRGt.jpg",
    });
  });

  it.each([
    { ...base, provider: "imdb" },
    { ...base, id: " " },
    { ...base, title: "" },
    { ...base, url: "http://www.themoviedb.org/tv/1396" },
    { ...base, url: "https://anilist.co/anime/1" },
    { ...base, url: "https://user:pw@www.themoviedb.org/tv/1396" },
    null,
    [],
  ])("refuses %j", (raw) => {
    expect(parseInfo(raw)).toBeUndefined();
  });

  it("drops a cover on another host, and impossible years", () => {
    expect(parseInfo({ ...base, cover: "https://tracker.example/pixel.gif", year: 20081 })).toEqual(
      base,
    );
  });
});

describe("helpers", () => {
  it("joins format, year and creator", () => {
    expect(infoLine({ ...base, provider: "tmdb", year: 2008, format: "TV series" })).toBe(
      "TV series · 2008",
    );
  });

  it.each([
    ["Anime", "anime"],
    ["Manga to read", "book"],
    ["Books", "book"],
    ["To read", "book"],
    ["Films", "movie"],
    ["TV shows", "movie"],
    ["Watch later", "movie"],
    ["Podcasts", undefined],
  ])("guesses %s holds %s", (name, kind) => {
    expect(guessKind(name)).toBe(kind);
  });
});
