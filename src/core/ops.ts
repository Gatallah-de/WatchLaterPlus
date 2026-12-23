/**
 * Every change to the data, as pure functions from one {@link State} to the next. They never
 * mutate their input and return the same state object when nothing changed.
 */

import {
  fail,
  type Change,
  type Env,
  type Item,
  type List,
  type Result,
  type State,
} from "./schema";
import type { Source } from "./source";
import { normalizeListName, normalizeTitle, titleKey } from "./text";

export function createList(state: State, name: string, env: Env): Change<Result<{ list: List }>> {
  const clean = normalizeListName(name);
  if (!clean) return { state, result: fail("Give the list a name.") };
  const lower = clean.toLowerCase();
  if (state.lists.some((l) => l.name.toLowerCase() === lower)) {
    return { state, result: fail(`There is already a list called “${clean}”.`) };
  }
  const list: List = { id: env.newId(), name: clean, createdAt: env.now() };
  return { state: { ...state, lists: [...state.lists, list] }, result: { ok: true, list } };
}

/**
 * Adds a title to the top of a list. A title the list already holds is not added twice:
 * the result is the existing item with `added: false`.
 */
export function addItem(
  state: State,
  { listId, title, source }: { listId: string; title: string; source?: Source | undefined },
  env: Env,
): Change<Result<{ item: Item; added: boolean }>> {
  if (!state.lists.some((l) => l.id === listId)) {
    return { state, result: fail("That list no longer exists.") };
  }
  const clean = normalizeTitle(title);
  if (!clean) return { state, result: fail("There is nothing to save.") };
  const key = titleKey(clean);
  const existing = state.items.find((i) => i.listId === listId && titleKey(i.title) === key);
  if (existing) return { state, result: { ok: true, item: existing, added: false } };

  const fields = { id: env.newId(), listId, title: clean, createdAt: env.now() };
  const item: Item = source ? { ...fields, source } : fields;
  return {
    state: { ...state, items: [item, ...state.items] },
    result: { ok: true, item, added: true },
  };
}

export function deleteItems(state: State, ids: readonly string[]): Change<{ deleted: number }> {
  const remove = new Set(ids);
  const items = state.items.filter((i) => !remove.has(i.id));
  const deleted = state.items.length - items.length;
  return { state: deleted ? { ...state, items } : state, result: { deleted } };
}

/**
 * Deletes a list with its items, or, with `moveTo`, moves its items to that list first
 * (a title the target list already holds is not duplicated). The last list cannot be deleted.
 */
export function deleteList(
  state: State,
  { id, moveTo }: { id: string; moveTo?: string | undefined },
): Change<Result<{ deleted: number; moved: number }>> {
  if (!state.lists.some((l) => l.id === id)) {
    return { state, result: fail("That list no longer exists.") };
  }
  if (state.lists.length === 1) return { state, result: fail("You can’t delete your only list.") };
  if (moveTo !== undefined && (moveTo === id || !state.lists.some((l) => l.id === moveTo))) {
    return { state, result: fail("Choose another existing list to move the items to.") };
  }

  const lists = state.lists.filter((l) => l.id !== id);
  const inList = state.items.filter((i) => i.listId === id);
  if (moveTo === undefined) {
    const items = state.items.filter((i) => i.listId !== id);
    return {
      state: { ...state, lists, items },
      result: { ok: true, deleted: inList.length, moved: 0 },
    };
  }

  const targetKeys = new Set(
    state.items.filter((i) => i.listId === moveTo).map((i) => titleKey(i.title)),
  );
  let moved = 0;
  const items: Item[] = [];
  for (const item of state.items) {
    if (item.listId !== id) items.push(item);
    else if (!targetKeys.has(titleKey(item.title))) {
      items.push({ ...item, listId: moveTo });
      moved++;
    }
  }
  return {
    state: { ...state, lists, items },
    result: { ok: true, deleted: inList.length - moved, moved },
  };
}
