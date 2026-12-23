/**
 * Looking items up: asks the provider for the item's list, caches the answer, applies a
 * choice and keeps a small copy of the cover on the device.
 *
 * Nothing here runs unless the person asked: a "Find details" click, a bulk lookup, or new
 * items while the "look up automatically" setting is on (it is off by default).
 */

import { PROVIDER_FOR, PROVIDER_NAMES, parseInfo, type Info, type Provider } from "../core/info";
import { setInfo } from "../core/ops";
import { fail, type Item, type Result, type State } from "../core/schema";
import { SETTINGS_KEY, parseSettings, type Settings } from "../core/settings";
import { titleKey } from "../core/text";
import type { KeyValueArea, Store } from "../store/store";
import {
  aniListRequest,
  openLibraryRequest,
  parseAniList,
  parseOpenLibrary,
  parseTmdb,
  tmdbRequest,
  type Candidate,
  type ProviderRequest,
} from "./providers";

export const CACHE_PREFIX = "lookup:";
export const COVER_PREFIX = "cover:";
export const CACHE_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** The storage key of an item's cover copy (a data: URL). */
export function coverKey(info: Info): string {
  return `${COVER_PREFIX}${info.provider}:${info.id}`;
}

export interface LookupDeps {
  store: Store;
  area: KeyValueArea;
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  /** Scales an image down and returns it as a data: URL. */
  thumbnail: (image: Blob) => Promise<string>;
  now: () => number;
}

interface CacheEntry {
  at: number;
  candidates: { info: unknown; altTitles: unknown }[];
}

/** An error worth telling the person, as opposed to a bug. */
class LookupError extends Error {}

export function createLookup({ store, area, fetch, thumbnail, now }: LookupDeps) {
  async function settings(): Promise<Settings> {
    return parseSettings((await area.get(SETTINGS_KEY))[SETTINGS_KEY]);
  }

  /** The item and the provider its list is looked up in, or why it cannot be looked up. */
  function target(state: State, itemId: string): Result<{ item: Item; provider: Provider }> {
    const item = state.items.find((i) => i.id === itemId);
    if (!item) return fail("That item no longer exists.");
    const kind = state.lists.find((l) => l.id === item.listId)?.kind;
    if (!kind) return fail("Choose what this list holds in settings to look its items up.");
    return { ok: true, item, provider: PROVIDER_FOR[kind] };
  }

  async function request(provider: Provider, title: string): Promise<ProviderRequest> {
    if (provider === "openlibrary") return openLibraryRequest(title);
    if (provider === "anilist") return aniListRequest(title);
    const { tmdbKey } = await settings();
    if (!tmdbKey) {
      throw new LookupError("Add your TMDB key in settings to look up movies and series.");
    }
    return tmdbRequest(title, tmdbKey);
  }

  function parse(provider: Provider, json: unknown): Candidate[] {
    if (provider === "openlibrary") return parseOpenLibrary(json);
    if (provider === "anilist") return parseAniList(json);
    return parseTmdb(json);
  }

  /** The provider's candidates for a title, from the cache when it is fresh. */
  async function candidates(provider: Provider, title: string): Promise<Candidate[]> {
    const key = `${CACHE_PREFIX}${provider}:${titleKey(title)}`;
    const cached = (await area.get(key))[key] as CacheEntry | undefined;
    if (cached && typeof cached.at === "number" && now() - cached.at < CACHE_DAYS * DAY) {
      return (Array.isArray(cached.candidates) ? cached.candidates : []).flatMap((c) => {
        const info = parseInfo(c.info);
        const altTitles = Array.isArray(c.altTitles)
          ? c.altTitles.filter((t): t is string => typeof t === "string")
          : [];
        return info ? [{ info, altTitles }] : [];
      });
    }

    const name = PROVIDER_NAMES[provider];
    const { url, init } = await request(provider, title);
    let response: Response;
    try {
      response = await fetch(url, { ...init, credentials: "omit", referrerPolicy: "no-referrer" });
    } catch {
      throw new LookupError(`Could not reach ${name}. Check your connection and try again.`);
    }
    if (response.status === 401) {
      throw new LookupError(`${name} refused the key. Check it in settings.`);
    }
    if (response.status === 429) throw new LookupError(`${name} is busy. Try again in a minute.`);
    if (!response.ok) throw new LookupError(`${name} answered with an error (${response.status}).`);
    let json: unknown;
    try {
      json = await response.json();
    } catch {
      throw new LookupError(`${name} sent an answer WatchLater+ cannot read.`);
    }
    const found = parse(provider, json);
    await area.set({ [key]: { at: now(), candidates: found } satisfies CacheEntry });
    return found;
  }

  /** Downloads the cover and keeps a small copy. Failing is fine: the item just has none. */
  async function saveCover(info: Info): Promise<boolean> {
    if (!info.cover) return false;
    try {
      const response = await fetch(info.cover, {
        credentials: "omit",
        referrerPolicy: "no-referrer",
      });
      const image = await response.blob();
      if (!response.ok || !image.type.startsWith("image/") || image.size > MAX_IMAGE_BYTES) {
        return false;
      }
      await area.set({ [coverKey(info)]: await thumbnail(image) });
      return true;
    } catch {
      return false;
    }
  }

  /** Applies the details the person chose (or removes them) and fetches the cover. */
  async function choose(
    itemId: string,
    info: Info | null,
  ): Promise<Result<{ item: Item; before: Item[] }>> {
    const result = await store.update((s) => setInfo(s, itemId, info));
    if (result.ok && info) {
      const key = coverKey(info);
      if ((await area.get(key))[key] === undefined) await saveCover(info);
    }
    return result;
  }

  /** The candidates for one item, best match first. */
  async function search(itemId: string): Promise<Result<{ candidates: Info[] }>> {
    const found = target(await store.read(), itemId);
    if (!found.ok) return found;
    try {
      const list = await candidates(found.provider, found.item.title);
      return { ok: true, candidates: list.map((c) => c.info) };
    } catch (error) {
      if (error instanceof LookupError) return fail(error.message);
      throw error;
    }
  }

  /**
   * Looks items up and applies a candidate only when its title is the item's title (compared
   * like duplicates are); anything less certain is left for the person to choose. Items that
   * already have details, or whose list holds something else, are skipped. When a service
   * fails, it is not asked again for the remaining items, which count as failed, and the
   * first error is returned with the counts; the other services carry on.
   */
  async function auto(
    ids: readonly string[],
  ): Promise<
    Result<{ found: number; notFound: number; skipped: number; failed: number; error?: string }>
  > {
    let found = 0;
    let notFound = 0;
    let skipped = 0;
    let failedItems = 0;
    const failed = new Map<Provider, string>();
    for (const id of ids) {
      const t = target(await store.read(), id);
      if (!t.ok || t.item.info) {
        skipped++;
        continue;
      }
      if (failed.has(t.provider)) {
        failedItems++;
        continue;
      }
      let list: Candidate[];
      try {
        list = await candidates(t.provider, t.item.title);
      } catch (error) {
        if (!(error instanceof LookupError)) throw error;
        failed.set(t.provider, error.message);
        failedItems++;
        continue;
      }
      const key = titleKey(t.item.title);
      const match = list.find((c) =>
        [c.info.title, ...c.altTitles].some((x) => titleKey(x) === key),
      );
      if (!match) {
        notFound++;
        continue;
      }
      const applied = await choose(id, match.info);
      if (applied.ok) found++;
      else skipped++;
    }
    const [error] = failed.values();
    return {
      ok: true,
      found,
      notFound,
      skipped,
      failed: failedItems,
      ...(error !== undefined && { error }),
    };
  }

  // Automatic lookups of new items run one after another, so a burst of saves does not
  // become a burst of requests.
  let queue: Promise<unknown> = Promise.resolve();

  /** Called for every newly saved item; does nothing unless the setting is on. */
  function onItemAdded(item: Item): Promise<void> {
    const run = queue.then(async () => {
      if (!(await settings()).autoLookup) return;
      const result = await auto([item.id]);
      if (result.ok && result.error) {
        console.warn("WatchLater+ could not look up", item.title, result.error);
      }
    });
    queue = run.catch((error: unknown) => {
      console.error("WatchLater+ lookup failed", error);
    });
    return queue as Promise<void>;
  }

  /**
   * Removes cached answers older than {@link CACHE_DAYS} and cover copies no item uses.
   * `all` is every stored key with its value.
   */
  async function cleanUp(all: Record<string, unknown>): Promise<number> {
    const state = await store.read();
    const used = new Set(state.items.flatMap((i) => (i.info ? [coverKey(i.info)] : [])));
    const stale = Object.entries(all).filter(([key, value]) => {
      if (key.startsWith(COVER_PREFIX)) return !used.has(key);
      if (!key.startsWith(CACHE_PREFIX)) return false;
      const at = (value as Partial<CacheEntry> | undefined)?.at;
      return typeof at !== "number" || now() - at >= CACHE_DAYS * DAY;
    });
    for (const [key] of stale) await area.remove(key);
    return stale.length;
  }

  return { search, choose, auto, onItemAdded, saveCover, cleanUp };
}

export type Lookup = ReturnType<typeof createLookup>;
