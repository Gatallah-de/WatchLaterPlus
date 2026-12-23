/** Searching, filtering and sorting items for the side panel. Pure functions. */

import { STATUSES, statusOf, type Item, type State, type Status } from "./schema";
import { sourceHost } from "./source";

export const SORTS = ["newest", "oldest", "title", "rating"] as const;
export type Sort = (typeof SORTS)[number];

export const SORT_LABELS: Readonly<Record<Sort, string>> = {
  newest: "Newest first",
  oldest: "Oldest first",
  title: "Title A–Z",
  rating: "Highest rated",
};

export interface Query {
  /** Words that must all appear in the title, notes, tags, source or looked-up details. */
  text: string;
  listId?: string | undefined;
  status?: Status | undefined;
  tag?: string | undefined;
  sort: Sort;
}

export const EMPTY_QUERY: Query = { text: "", sort: "newest" };

/** Lower case without accents, so that "pokemon" finds "Pokémon". */
export function fold(text: string): string {
  return text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
}

function searchText(item: Item): string {
  const parts = [item.title, item.notes ?? "", ...(item.tags ?? [])];
  if (item.source) parts.push(sourceHost(item.source), item.source.title ?? "");
  if (item.info) parts.push(item.info.title, item.info.creator ?? "", String(item.info.year ?? ""));
  return fold(parts.join("\n"));
}

const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

const compare: Readonly<Record<Sort, (a: Item, b: Item) => number>> = {
  newest: (a, b) => b.createdAt - a.createdAt,
  oldest: (a, b) => a.createdAt - b.createdAt,
  title: (a, b) => collator.compare(a.title, b.title),
  // Unrated items last; equal ratings newest first.
  rating: (a, b) => (b.rating ?? 0) - (a.rating ?? 0) || b.createdAt - a.createdAt,
};

/** The items matching every part of the query, in its order. */
export function queryItems(state: State, query: Query): Item[] {
  const words = fold(query.text).split(/\s+/).filter(Boolean);
  const matches = state.items.filter(
    (item) =>
      (query.listId === undefined || item.listId === query.listId) &&
      (query.status === undefined || statusOf(item) === query.status) &&
      (query.tag === undefined || (item.tags ?? []).includes(query.tag)) &&
      (words.length === 0 || words.every((w) => searchText(item).includes(w))),
  );
  return matches.sort(compare[query.sort]);
}

/** How many items each status has, counting only the items of `listId` if given. */
export function statusCounts(state: State, listId?: string): Record<Status | "all", number> {
  const counts = { all: 0, ...Object.fromEntries(STATUSES.map((s) => [s, 0])) } as Record<
    Status | "all",
    number
  >;
  for (const item of state.items) {
    if (listId !== undefined && item.listId !== listId) continue;
    counts.all++;
    counts[statusOf(item)]++;
  }
  return counts;
}

/** Every tag in use, alphabetically. */
export function allTags(state: State): string[] {
  const tags = new Set(state.items.flatMap((i) => i.tags ?? []));
  return [...tags].sort(collator.compare);
}
