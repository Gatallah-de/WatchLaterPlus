/** The right-click menu, derived from the lists. */

import type { List } from "../core/schema";

export const ROOT_MENU_ID = "root";
export const NEW_LIST_MENU_ID = "new-list";
const ADD_PREFIX = "add:";

export interface MenuEntry {
  id: string;
  parentId?: string;
  title: string;
}

/** "Add to WatchLater+" with one entry per list, then "New list…". */
export function menuEntries(lists: readonly List[]): MenuEntry[] {
  return [
    { id: ROOT_MENU_ID, title: "Add to WatchLater+" },
    ...lists.map((l) => ({ id: ADD_PREFIX + l.id, parentId: ROOT_MENU_ID, title: l.name })),
    { id: NEW_LIST_MENU_ID, parentId: ROOT_MENU_ID, title: "New list…" },
  ];
}

/** The list a menu entry adds to, or null for any other entry. */
export function listIdFromMenu(menuItemId: string | number): string | null {
  const id = String(menuItemId);
  return id.startsWith(ADD_PREFIX) ? id.slice(ADD_PREFIX.length) : null;
}

/** Changes exactly when the menu would look different. */
export function menuSignature(lists: readonly List[]): string {
  return JSON.stringify(lists.map((l) => [l.id, l.name]));
}
