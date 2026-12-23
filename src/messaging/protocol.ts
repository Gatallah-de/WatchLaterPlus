/**
 * Messages between the extension's pages and the background service worker, which owns the
 * data (see store/store.ts). Pages read and change data only through these.
 */

import { parseInfo, type Info } from "../core/info";
import { parseItem, type ItemChanges } from "../core/item";
import type { Settings } from "../core/settings";
import {
  isKind,
  isRating,
  isStatus,
  type Item,
  type Kind,
  type List,
  type Result,
  type State,
} from "../core/schema";
import { parseSource, type Source } from "../core/source";

export type Request =
  | { type: "getState" }
  /** With `addTitle`, the title is saved to the new list in the same step. */
  | { type: "createList"; name: string; addTitle?: string; source?: Source }
  | { type: "addItem"; listId: string; title: string; source?: Source }
  | { type: "deleteItems"; ids: string[] }
  | { type: "updateItems"; ids: string[]; changes: ItemChanges }
  | { type: "moveItems"; ids: string[]; listId: string }
  /** Undo: puts back items as an earlier response returned them (`items` or `before`). */
  | { type: "restoreItems"; items: Item[] }
  /** `null`: the list's items are not looked up. */
  | { type: "setListKind"; id: string; kind: Kind | null }
  /** Details the person chose for an item; `null` removes them. */
  | { type: "setInfo"; itemId: string; info: Info | null }
  /** Asks the provider for the item's list for candidates. Sends the item's title. */
  | { type: "lookup"; itemId: string }
  /** Looks items up and applies exact title matches only. Sends their titles. */
  | { type: "autoLookup"; ids: string[] }
  | { type: "getSettings" }
  | { type: "updateSettings"; changes: { autoLookup?: boolean; tmdbKey?: string } }
  /** Without `moveTo`, the list's items are deleted with it. */
  | { type: "deleteList"; id: string; moveTo?: string }
  /** Replaces all data with a JSON backup (any version). */
  | { type: "importState"; data: unknown };

export interface Responses {
  getState: Result<{ state: State }>;
  createList: Result<{ list: List; item?: Item }>;
  addItem: Result<{ item: Item; added: boolean }>;
  deleteItems: Result<{ deleted: number; items: Item[] }>;
  updateItems: Result<{ updated: number; before: Item[] }>;
  moveItems: Result<{ moved: number; skipped: number; before: Item[] }>;
  restoreItems: Result<{ restored: number; skipped: number }>;
  setListKind: Result<{ list: List }>;
  setInfo: Result<{ item: Item; before: Item[] }>;
  lookup: Result<{ candidates: Info[] }>;
  /** `failed` items were not looked up because their service failed with `error`. */
  autoLookup: Result<{
    found: number;
    notFound: number;
    skipped: number;
    failed: number;
    error?: string;
  }>;
  getSettings: Result<{ settings: Settings }>;
  updateSettings: Result<{ settings: Settings }>;
  deleteList: Result<{ deleted: number; moved: number }>;
  importState: Result<{ lists: number; items: number }>;
}

export type Response<R extends Request = Request> = Responses[R["type"]];

/**
 * What the background worker asks the in-page overlay (entrypoints/overlay) to show. The
 * overlay is injected only into the tab the person just acted on, and sends any change it
 * makes as a {@link Request} like every other page.
 */
export type OverlayCall =
  /** A short confirmation; with `undoItemId`, an Undo button deletes that item again. */
  | { kind: "toast"; message: string; undoItemId?: string; error?: boolean }
  /** Keyboard shortcut: choose a list for the selected text (read in the page). */
  | { kind: "saveDialog" }
  /** "New list…" in the context menu: name a list for `title`. */
  | { kind: "newListDialog"; title: string };

/** The name under which the overlay script registers itself in the page's isolated world. */
export const OVERLAY_GLOBAL = "__watchLaterPlusOverlay";

/** Checks that a message received from another context is a well-formed {@link Request}. */
export function parseRequest(message: unknown): Request | null {
  if (typeof message !== "object" || message === null) return null;
  const m = message as Record<string, unknown>;
  const isString = (x: unknown): x is string => typeof x === "string";
  const optionalString = (x: unknown) => x === undefined || isString(x);
  const isStrings = (x: unknown): x is string[] => Array.isArray(x) && x.every(isString);
  // A source the item cannot keep (a chrome:// page, say) is dropped; the item is still saved.
  const source = parseSource(m.source);
  const withSource = source ? { source } : {};
  switch (m.type) {
    case "getState":
      return { type: "getState" };
    case "createList":
      return isString(m.name) && optionalString(m.addTitle)
        ? {
            type: "createList",
            name: m.name,
            ...(isString(m.addTitle) && { addTitle: m.addTitle }),
            ...withSource,
          }
        : null;
    case "addItem":
      return isString(m.listId) && isString(m.title)
        ? { type: "addItem", listId: m.listId, title: m.title, ...withSource }
        : null;
    case "deleteItems":
      return isStrings(m.ids) ? { type: "deleteItems", ids: m.ids } : null;
    case "updateItems": {
      const changes = parseChanges(m.changes);
      return isStrings(m.ids) && changes ? { type: "updateItems", ids: m.ids, changes } : null;
    }
    case "moveItems":
      return isStrings(m.ids) && isString(m.listId)
        ? { type: "moveItems", ids: m.ids, listId: m.listId }
        : null;
    case "restoreItems": {
      if (!Array.isArray(m.items)) return null;
      const items = m.items.map(parseItem);
      return items.every((i) => i !== null) ? { type: "restoreItems", items } : null;
    }
    case "setListKind":
      return isString(m.id) && (m.kind === null || isKind(m.kind))
        ? { type: "setListKind", id: m.id, kind: m.kind }
        : null;
    case "setInfo": {
      if (!isString(m.itemId)) return null;
      if (m.info === null) return { type: "setInfo", itemId: m.itemId, info: null };
      const info = parseInfo(m.info);
      return info ? { type: "setInfo", itemId: m.itemId, info } : null;
    }
    case "lookup":
      return isString(m.itemId) ? { type: "lookup", itemId: m.itemId } : null;
    case "autoLookup":
      return isStrings(m.ids) ? { type: "autoLookup", ids: m.ids } : null;
    case "getSettings":
      return { type: "getSettings" };
    case "updateSettings": {
      const c = m.changes as Record<string, unknown> | null | undefined;
      if (typeof c !== "object" || c === null) return null;
      if (c.autoLookup !== undefined && typeof c.autoLookup !== "boolean") return null;
      if (!optionalString(c.tmdbKey)) return null;
      return {
        type: "updateSettings",
        changes: {
          ...(typeof c.autoLookup === "boolean" && { autoLookup: c.autoLookup }),
          ...(isString(c.tmdbKey) && { tmdbKey: c.tmdbKey }),
        },
      };
    }
    case "deleteList":
      return isString(m.id) && optionalString(m.moveTo)
        ? { type: "deleteList", id: m.id, ...(isString(m.moveTo) && { moveTo: m.moveTo }) }
        : null;
    case "importState":
      return "data" in m ? { type: "importState", data: m.data } : null;
    default:
      return null;
  }
}

/** The {@link ItemChanges} of an `updateItems` request, or null if any field has the wrong type. */
function parseChanges(raw: unknown): ItemChanges | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const d = raw as Record<string, unknown>;
  const changes: ItemChanges = {};
  const strings = (x: unknown): x is string[] =>
    Array.isArray(x) && x.every((t) => typeof t === "string");
  if (d.title !== undefined) {
    if (typeof d.title !== "string") return null;
    changes.title = d.title;
  }
  if (d.status !== undefined) {
    if (!isStatus(d.status)) return null;
    changes.status = d.status;
  }
  if (d.rating !== undefined) {
    if (d.rating !== null && !isRating(d.rating)) return null;
    changes.rating = d.rating;
  }
  if (d.notes !== undefined) {
    if (typeof d.notes !== "string") return null;
    changes.notes = d.notes;
  }
  for (const key of ["tags", "addTags", "removeTags"] as const) {
    const value = d[key];
    if (value === undefined) continue;
    if (!strings(value)) return null;
    changes[key] = value;
  }
  return changes;
}
