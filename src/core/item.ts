/** Building items, and reading their fields from untrusted input. */

import { parseInfo, type Info } from "./info";
import { isRating, isStatus, type Item, type Rating, type Status } from "./schema";
import { parseSource, type Source } from "./source";
import { normalizeNotes, normalizeTags, normalizeTitle } from "./text";

/** Every field of an item; the optional ones may also be given with their default value. */
export interface ItemFields {
  id: string;
  listId: string;
  title: string;
  createdAt: number;
  source?: Source | undefined;
  status?: Status | undefined;
  rating?: Rating | undefined;
  notes?: string | undefined;
  tags?: readonly string[] | undefined;
  info?: Info | undefined;
}

/**
 * The one place items are put together. Fields at their default (no source, "planned",
 * unrated, empty notes or tags) are left out, and the others always come in the same order,
 * so the same item always serialises to the same JSON. Notes and tags are cleaned here.
 */
export function makeItem(fields: ItemFields): Item {
  const { id, listId, title, createdAt, source, status, rating, info } = fields;
  const notes = fields.notes === undefined ? "" : normalizeNotes(fields.notes);
  const tags = fields.tags === undefined ? [] : normalizeTags(fields.tags);
  return {
    id,
    listId,
    title,
    createdAt,
    ...(source && { source }),
    ...(status && status !== "planned" && { status }),
    ...(rating && { rating }),
    ...(notes && { notes }),
    ...(tags.length > 0 && { tags }),
    ...(info && { info }),
  };
}

/** What a person can change about an item besides its list. `rating: null` removes the rating. */
export interface ItemChanges {
  title?: string;
  status?: Status;
  rating?: Rating | null;
  notes?: string;
  /** Replaces the tags. */
  tags?: readonly string[];
  addTags?: readonly string[];
  removeTags?: readonly string[];
}

/**
 * The optional fields of an item from untrusted input (stored data, a backup, a message).
 * Anything invalid is left out, so the item falls back to the default for that field.
 */
export function parseOptionalFields(
  raw: Record<string, unknown>,
): Pick<ItemFields, "source" | "status" | "rating" | "notes" | "tags" | "info"> {
  return {
    source: parseSource(raw.source),
    status: isStatus(raw.status) ? raw.status : undefined,
    rating: isRating(raw.rating) ? raw.rating : undefined,
    notes: typeof raw.notes === "string" ? raw.notes : undefined,
    tags: Array.isArray(raw.tags)
      ? raw.tags.filter((t): t is string => typeof t === "string")
      : undefined,
    info: parseInfo(raw.info),
  };
}

/** Two items are the same if they serialise the same; {@link makeItem} keeps that reliable. */
export function sameItem(a: Item, b: Item): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * A whole item from untrusted input (an undo sent by a page), or null if it lacks an id, a
 * list, a usable title or a valid date. Unlike `migrate`, nothing is invented or repaired.
 */
export function parseItem(raw: unknown): Item | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const { id, listId, createdAt } = r;
  const title = typeof r.title === "string" ? normalizeTitle(r.title) : "";
  if (typeof id !== "string" || !id || typeof listId !== "string" || !listId || !title) {
    return null;
  }
  if (typeof createdAt !== "number" || !Number.isFinite(createdAt) || createdAt < 0) return null;
  return makeItem({ id, listId, title, createdAt, ...parseOptionalFields(r) });
}
