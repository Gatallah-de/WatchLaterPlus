/**
 * Messages between the extension's pages and the background service worker, which owns the
 * data (see store/store.ts). Pages read and change data only through these.
 */

import { parseItem, type Details } from "../core/item";
import { isRating, isStatus, type Item, type List, type Result, type State } from "../core/schema";
import { parseSource, type Source } from "../core/source";

export type Request =
  | { type: "getState" }
  /** With `addTitle`, the title is saved to the new list in the same step. */
  | { type: "createList"; name: string; addTitle?: string; source?: Source }
  | { type: "addItem"; listId: string; title: string; source?: Source }
  | { type: "deleteItems"; ids: string[] }
  | { type: "updateItems"; ids: string[]; details: Details }
  | { type: "moveItems"; ids: string[]; listId: string }
  /** Undo: puts back items as an earlier response returned them (`items` or `before`). */
  | { type: "restoreItems"; items: Item[] }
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
      const details = parseDetails(m.details);
      return isStrings(m.ids) && details ? { type: "updateItems", ids: m.ids, details } : null;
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

/** The {@link Details} of an `updateItems` request, or null if any field has the wrong type. */
function parseDetails(raw: unknown): Details | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const d = raw as Record<string, unknown>;
  const details: Details = {};
  const strings = (x: unknown): x is string[] =>
    Array.isArray(x) && x.every((t) => typeof t === "string");
  if (d.title !== undefined) {
    if (typeof d.title !== "string") return null;
    details.title = d.title;
  }
  if (d.status !== undefined) {
    if (!isStatus(d.status)) return null;
    details.status = d.status;
  }
  if (d.rating !== undefined) {
    if (d.rating !== null && !isRating(d.rating)) return null;
    details.rating = d.rating;
  }
  if (d.notes !== undefined) {
    if (typeof d.notes !== "string") return null;
    details.notes = d.notes;
  }
  for (const key of ["tags", "addTags", "removeTags"] as const) {
    const value = d[key];
    if (value === undefined) continue;
    if (!strings(value)) return null;
    details[key] = value;
  }
  return details;
}
