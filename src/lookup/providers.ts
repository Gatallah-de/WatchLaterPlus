/**
 * How to ask Open Library, AniList and TMDB for a title, and how to read their answers.
 * Pure functions: the requests are only described here and sent by `lookup/service`.
 *
 * Only the title goes out. All three services allow requests from any origin (CORS), so the
 * extension needs no host permissions to reach them.
 */

import { parseInfo, type Info, type Provider } from "../core/info";

export interface Candidate {
  readonly info: Info;
  /** Other titles the work is known by (original, romaji, synonyms), for matching. */
  readonly altTitles: readonly string[];
}

export interface ProviderRequest {
  readonly url: string;
  readonly init: RequestInit;
}

export const MAX_CANDIDATES = 6;

/* ----------------------------- Open Library ---------------------------- */

export function openLibraryRequest(title: string): ProviderRequest {
  const url = new URL("https://openlibrary.org/search.json");
  url.searchParams.set("title", title);
  url.searchParams.set("limit", String(MAX_CANDIDATES));
  url.searchParams.set("fields", "key,title,subtitle,author_name,first_publish_year,cover_i");
  return { url: url.href, init: { method: "GET" } };
}

export function parseOpenLibrary(json: unknown): Candidate[] {
  return records(field(json, "docs")).flatMap((doc) => {
    const key = str(doc.key);
    const authors = strings(doc.author_name).slice(0, 2);
    const cover = typeof doc.cover_i === "number" ? doc.cover_i : undefined;
    return candidate("openlibrary", {
      id: key,
      url: `https://openlibrary.org${key}`,
      title: str(doc.title),
      year: doc.first_publish_year,
      creator: authors.join(", "),
      cover: cover === undefined ? undefined : `https://covers.openlibrary.org/b/id/${cover}-M.jpg`,
    });
  });
}

/* -------------------------------- AniList ------------------------------ */

const ANILIST_QUERY = `query ($search: String) {
  Page(perPage: ${MAX_CANDIDATES}) {
    media(search: $search, type: ANIME, isAdult: false, sort: SEARCH_MATCH) {
      id siteUrl format synonyms
      startDate { year }
      title { romaji english native }
      coverImage { large }
      studios(isMain: true) { nodes { name } }
    }
  }
}`;

const ANILIST_FORMATS: Readonly<Record<string, string>> = {
  TV: "TV",
  TV_SHORT: "TV short",
  MOVIE: "Movie",
  SPECIAL: "Special",
  OVA: "OVA",
  ONA: "ONA",
  MUSIC: "Music video",
};

export function aniListRequest(title: string): ProviderRequest {
  return {
    url: "https://graphql.anilist.co",
    init: {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ query: ANILIST_QUERY, variables: { search: title } }),
    },
  };
}

export function parseAniList(json: unknown): Candidate[] {
  const media = field(field(field(json, "data"), "Page"), "media");
  return records(media).flatMap((m) => {
    const titles = field(m, "title");
    const english = str(field(titles, "english"));
    const romaji = str(field(titles, "romaji"));
    const native = str(field(titles, "native"));
    const studio = records(field(field(m, "studios"), "nodes"))
      .map((n) => str(n.name))
      .find(Boolean);
    return candidate(
      "anilist",
      {
        id: typeof m.id === "number" ? String(m.id) : "",
        url: str(m.siteUrl),
        title: english || romaji,
        year: field(field(m, "startDate"), "year"),
        creator: studio,
        format: ANILIST_FORMATS[str(m.format)],
        cover: str(field(field(m, "coverImage"), "large")),
      },
      [romaji, native, english, ...strings(m.synonyms)],
    );
  });
}

/* --------------------------------- TMDB -------------------------------- */

/**
 * TMDB accepts two kinds of key: the short "API key" as a query parameter, and the long "API
 * read access token" (a JWT, starting with "eyJ") as a bearer token.
 */
export function tmdbRequest(title: string, key: string): ProviderRequest {
  const url = new URL("https://api.themoviedb.org/3/search/multi");
  url.searchParams.set("query", title);
  url.searchParams.set("include_adult", "false");
  const token = key.trim();
  const headers: Record<string, string> = { Accept: "application/json" };
  if (token.startsWith("eyJ")) headers.Authorization = `Bearer ${token}`;
  else url.searchParams.set("api_key", token);
  return { url: url.href, init: { method: "GET", headers } };
}

export function parseTmdb(json: unknown): Candidate[] {
  return records(field(json, "results"))
    .filter((r) => r.media_type === "movie" || r.media_type === "tv")
    .slice(0, MAX_CANDIDATES)
    .flatMap((r) => {
      const movie = r.media_type === "movie";
      const id = typeof r.id === "number" ? `${movie ? "movie" : "tv"}/${r.id}` : "";
      const date = str(movie ? r.release_date : r.first_air_date);
      const poster = str(r.poster_path);
      return candidate(
        "tmdb",
        {
          id,
          url: `https://www.themoviedb.org/${id}`,
          title: str(movie ? r.title : r.name),
          year: /^\d{4}/.test(date) ? Number(date.slice(0, 4)) : undefined,
          format: movie ? "Movie" : "TV series",
          cover: poster ? `https://image.tmdb.org/t/p/w185${poster}` : undefined,
        },
        [str(movie ? r.original_title : r.original_name)],
      );
    });
}

/* -------------------------------- helpers ------------------------------ */

function candidate(
  provider: Provider,
  raw: Record<string, unknown>,
  altTitles: readonly string[] = [],
): Candidate[] {
  const info = parseInfo({ provider, ...raw });
  if (!info) return [];
  const others = [...new Set(altTitles.filter((t) => t && t !== info.title))];
  return [{ info, altTitles: others }];
}

function field(x: unknown, key: string): unknown {
  return typeof x === "object" && x !== null ? (x as Record<string, unknown>)[key] : undefined;
}

function records(x: unknown): Record<string, unknown>[] {
  return Array.isArray(x)
    ? x.filter((r): r is Record<string, unknown> => typeof r === "object" && r !== null)
    : [];
}

function str(x: unknown): string {
  return typeof x === "string" ? x : "";
}

function strings(x: unknown): string[] {
  return Array.isArray(x) ? x.filter((s): s is string => typeof s === "string") : [];
}
