/** Details looked up for an item in Open Library, AniList or TMDB. */

import type { Kind } from "./schema";
import { cleanText, truncate } from "./text";

export const PROVIDERS = ["openlibrary", "anilist", "tmdb"] as const;
export type Provider = (typeof PROVIDERS)[number];

export const PROVIDER_NAMES: Readonly<Record<Provider, string>> = {
  openlibrary: "Open Library",
  anilist: "AniList",
  tmdb: "TMDB",
};

/** Which service a list of each kind is looked up in. */
export const PROVIDER_FOR: Readonly<Record<Kind, Provider>> = {
  movie: "tmdb",
  book: "openlibrary",
  anime: "anilist",
};

export interface Info {
  readonly provider: Provider;
  /** The provider's id for the work, e.g. "/works/OL893415W" or "154587". */
  readonly id: string;
  /** The work's page at the provider. */
  readonly url: string;
  /** The title the provider knows it by. */
  readonly title: string;
  readonly year?: number;
  /** Author or studio. */
  readonly creator?: string;
  /** "Movie", "TV series", "TV", "OVA" and the like. */
  readonly format?: string;
  /** The cover image at the provider. The extension's pages show a copy kept on the device. */
  readonly cover?: string;
}

/** Hosts each provider's links and covers may point to; anything else is refused. */
const PAGE_HOSTS: Readonly<Record<Provider, readonly string[]>> = {
  openlibrary: ["openlibrary.org"],
  anilist: ["anilist.co"],
  tmdb: ["www.themoviedb.org"],
};
const COVER_HOSTS: Readonly<Record<Provider, readonly string[]>> = {
  openlibrary: ["covers.openlibrary.org"],
  anilist: ["s4.anilist.co"],
  tmdb: ["image.tmdb.org"],
};

export const MAX_INFO_TITLE_LENGTH = 200;
export const MAX_CREATOR_LENGTH = 120;

/**
 * An {@link Info} from untrusted input (stored data, a backup, a message, a provider's
 * answer), or undefined if it lacks a provider, id, title or a link on the provider's site.
 * A cover elsewhere than the provider's image host is dropped.
 */
export function parseInfo(raw: unknown): Info | undefined {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const provider = (PROVIDERS as readonly unknown[]).includes(r.provider)
    ? (r.provider as Provider)
    : undefined;
  if (!provider) return undefined;
  const id = typeof r.id === "string" ? r.id.trim().slice(0, 100) : "";
  const title =
    typeof r.title === "string" ? truncate(cleanText(r.title), MAX_INFO_TITLE_LENGTH) : "";
  const url = httpsOn(r.url, PAGE_HOSTS[provider]);
  if (!id || !title || !url) return undefined;
  const year =
    typeof r.year === "number" && Number.isInteger(r.year) && r.year >= 1000 && r.year <= 3000
      ? r.year
      : undefined;
  const creator =
    typeof r.creator === "string" ? truncate(cleanText(r.creator), MAX_CREATOR_LENGTH) : "";
  const format = typeof r.format === "string" ? truncate(cleanText(r.format), 40) : "";
  const cover = httpsOn(r.cover, COVER_HOSTS[provider]);
  return {
    provider,
    id,
    url,
    title,
    ...(year !== undefined && { year }),
    ...(creator && { creator }),
    ...(format && { format }),
    ...(cover && { cover }),
  };
}

function httpsOn(raw: unknown, hosts: readonly string[]): string | undefined {
  if (typeof raw !== "string") return undefined;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || !hosts.includes(url.hostname)) return undefined;
    if (url.username || url.password || url.port) return undefined;
    return url.href.length <= 2048 ? url.href : undefined;
  } catch {
    return undefined;
  }
}

/** "Dune · 1965 · Frank Herbert", for showing under a title. */
export function infoLine(info: Info): string {
  return [info.format, info.year, info.creator].filter(Boolean).join(" · ");
}

/** A list's kind guessed from its name, for new lists and data from before version 7. */
export function guessKind(name: string): Kind | undefined {
  const n = name.toLowerCase();
  if (/anime|アニメ/.test(n)) return "anime";
  if (/book|read|novel|comic|manga|buch|bücher|livre|libro/.test(n)) return "book";
  if (/movie|film|series|show|tv|watch|cinema|kino|serie/.test(n)) return "movie";
  return undefined;
}
