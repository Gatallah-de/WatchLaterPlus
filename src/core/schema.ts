/** The stored data model. */

import type { Source } from "./source";

/**
 * Version history:
 * - 3: written by the JavaScript extension (1.x) under the storage key `rw_lists_v3` as
 *   `{ version, lists, items, settings }`. JSON backups from 1.x have the same shape.
 * - 4: same lists and items, `settings` (always empty) dropped, stored under `state`. Every
 *   id is unique, every item belongs to an existing list, and no list holds the same title
 *   twice.
 * - 5: items may have a `source`: the http(s) page they were saved from, with its title.
 * - 6: items may have a `status`, `rating`, `notes` and `tags`. Each is left out while it has
 *   its default (planned, unrated, empty), so items from version 5 are valid as they are.
 */
export const STATE_VERSION = 6;

/** Where an item stands. An item without a status is "planned". */
export const STATUSES = ["planned", "inProgress", "done"] as const;
export type Status = (typeof STATUSES)[number];

export const STATUS_LABELS: Readonly<Record<Status, string>> = {
  planned: "Planned",
  inProgress: "In progress",
  done: "Done",
};

export const MAX_RATING = 5;
/** A whole number of stars from 1 to {@link MAX_RATING}. */
export type Rating = 1 | 2 | 3 | 4 | 5;

export function isStatus(x: unknown): x is Status {
  return (STATUSES as readonly unknown[]).includes(x);
}

export function isRating(x: unknown): x is Rating {
  return Number.isInteger(x) && (x as number) >= 1 && (x as number) <= MAX_RATING;
}

export function statusOf(item: Item): Status {
  return item.status ?? "planned";
}

export interface List {
  readonly id: string;
  readonly name: string;
  /** Milliseconds since the epoch. */
  readonly createdAt: number;
}

export interface Item {
  readonly id: string;
  readonly listId: string;
  readonly title: string;
  /** Milliseconds since the epoch. */
  readonly createdAt: number;
  /** Missing for items saved before version 5, typed in by hand, or from non-web pages. */
  readonly source?: Source;
  /** Left out for "planned". */
  readonly status?: Exclude<Status, "planned">;
  readonly rating?: Rating;
  /** Non-empty, cleaned by `normalizeNotes`. */
  readonly notes?: string;
  /** Non-empty, cleaned by `normalizeTags`. */
  readonly tags?: readonly string[];
}

export interface State {
  readonly version: typeof STATE_VERSION;
  readonly lists: readonly List[];
  /** Newest first. */
  readonly items: readonly Item[];
}

/** Sources of ids and time, passed in so that tests are deterministic. */
export interface Env {
  newId(): string;
  now(): number;
}

export const browserEnv: Env = {
  newId: () => crypto.randomUUID(),
  now: () => Date.now(),
};

export type Result<T extends object = object> = ({ ok: true } & T) | { ok: false; error: string };

export function fail(error: string): { ok: false; error: string } {
  return { ok: false, error };
}

/** What a state change produced: the next state (the same object if nothing changed) and a result. */
export interface Change<R> {
  readonly state: State;
  readonly result: R;
}

const DEFAULT_LISTS: readonly Pick<List, "id" | "name">[] = [
  { id: "movies", name: "Movies" },
  { id: "books", name: "Books" },
  { id: "anime", name: "Anime" },
];

export function defaultLists(env: Env): List[] {
  const createdAt = env.now();
  return DEFAULT_LISTS.map((l) => ({ ...l, createdAt }));
}

export function defaultState(env: Env): State {
  return { version: STATE_VERSION, lists: defaultLists(env), items: [] };
}
