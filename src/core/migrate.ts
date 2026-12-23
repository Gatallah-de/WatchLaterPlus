/** Reading stored data and backups of any known version into the current {@link State}. */

import {
  STATE_VERSION,
  defaultLists,
  isKind,
  fail,
  type Env,
  type Item,
  type List,
  type Result,
  type State,
} from "./schema";
import { guessKind } from "./info";
import { makeItem, parseOptionalFields } from "./item";
import { normalizeListName, normalizeTitle, titleKey } from "./text";

/**
 * Accepts current data, data written by the 1.x extension and 1.x JSON backups, and repairs
 * what can be repaired (see {@link repair}). Refuses anything that is not WatchLater+ data
 * and data from a newer version, which this version would damage by rewriting it.
 */
export function migrate(raw: unknown, env: Env): Result<{ state: State }> {
  if (!isRecord(raw) || !(Array.isArray(raw.lists) || Array.isArray(raw.items))) {
    return fail("This is not WatchLater+ data.");
  }
  if (typeof raw.version === "number" && raw.version > STATE_VERSION) {
    return fail("This data comes from a newer version of WatchLater+. Update the extension first.");
  }
  // Versions 3 to 7 share the list and item shape (5 to 7 only add optional fields), so one
  // repair pass covers all of them.
  return { ok: true, state: repair(raw, env) };
}

/**
 * - Lists without a name get one; missing or repeated list ids get a new unique id.
 * - Before version 7, a list's kind is guessed from its name; later, an invalid kind is
 *   dropped.
 * - With no lists left, the default lists are created.
 * - Items with an empty title are dropped; missing or repeated item ids are replaced.
 * - Items whose list does not exist move to the first list.
 * - A title that a list already holds (compared like new items are) is dropped.
 * - Missing or invalid timestamps become the current time.
 * - A source without an http(s) URL is dropped (the item is kept), and so is an unknown
 *   status, a rating that is not 1 to 5, and anything in the tags that is not text.
 */
function repair(raw: Record<string, unknown>, env: Env): State {
  const guessed = !(typeof raw.version === "number" && raw.version >= 7);
  const lists: List[] = [];
  const listIds = new Set<string>();
  for (const entry of arrayOf(raw.lists)) {
    if (!isRecord(entry)) continue;
    const id = uniqueId(asString(entry.id) || env.newId(), listIds);
    const name = normalizeListName(asString(entry.name)) || "Untitled list";
    const kind = isKind(entry.kind) ? entry.kind : guessed ? guessKind(name) : undefined;
    const createdAt = timestamp(entry.createdAt, env);
    lists.push(kind ? { id, name, createdAt, kind } : { id, name, createdAt });
  }
  if (lists.length === 0) {
    for (const list of defaultLists(env)) {
      lists.push(list);
      listIds.add(list.id);
    }
  }
  const fallbackListId = (lists[0] as List).id;

  const items: Item[] = [];
  const itemIds = new Set<string>();
  const seenTitles = new Set<string>();
  for (const entry of arrayOf(raw.items)) {
    if (!isRecord(entry)) continue;
    const title = normalizeTitle(asString(entry.title));
    if (!title) continue;
    const storedListId = asString(entry.listId);
    const listId = listIds.has(storedListId) ? storedListId : fallbackListId;
    const titleInList = `${listId}\n${titleKey(title)}`;
    if (seenTitles.has(titleInList)) continue;
    seenTitles.add(titleInList);
    const storedId = asString(entry.id);
    const id = storedId && !itemIds.has(storedId) ? storedId : env.newId();
    itemIds.add(id);
    const createdAt = timestamp(entry.createdAt, env);
    items.push(makeItem({ id, listId, title, createdAt, ...parseOptionalFields(entry) }));
  }

  return { version: STATE_VERSION, lists, items };
}

function isRecord(x: unknown): x is Record<string, unknown> {
  return typeof x === "object" && x !== null && !Array.isArray(x);
}

function arrayOf(x: unknown): readonly unknown[] {
  return Array.isArray(x) ? x : [];
}

/** Strings as they are, finite numbers as text (1.x accepted numeric ids), anything else "". */
function asString(x: unknown): string {
  if (typeof x === "string") return x.trim();
  if (typeof x === "number" && Number.isFinite(x)) return String(x);
  return "";
}

function timestamp(x: unknown, env: Env): number {
  return typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : env.now();
}

/** `id`, or `id-1`, `id-2`, … if taken. Adds the result to `taken`. */
function uniqueId(id: string, taken: Set<string>): string {
  let candidate = id;
  for (let n = 1; taken.has(candidate); n++) candidate = `${id}-${n}`;
  taken.add(candidate);
  return candidate;
}
