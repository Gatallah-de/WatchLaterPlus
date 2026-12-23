/**
 * Every change to the data, as pure functions from one {@link State} to the next. They never
 * mutate their input and return the same state object when nothing changed.
 */

import {
  fail,
  type Change,
  type Env,
  type Item,
  type Kind,
  type List,
  type Result,
  type State,
} from "./schema";
import { guessKind, type Info } from "./info";
import { makeItem, sameItem, type ItemChanges } from "./item";
import type { Source } from "./source";
import { normalizeListName, normalizeTag, normalizeTitle, titleKey } from "./text";

export function createList(state: State, name: string, env: Env): Change<Result<{ list: List }>> {
  const clean = normalizeListName(name);
  if (!clean) return { state, result: fail("Give the list a name.") };
  const lower = clean.toLowerCase();
  if (state.lists.some((l) => l.name.toLowerCase() === lower)) {
    return { state, result: fail(`There is already a list called “${clean}”.`) };
  }
  const fields = { id: env.newId(), name: clean, createdAt: env.now() };
  const kind = guessKind(clean);
  const list: List = kind ? { ...fields, kind } : fields;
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

  const item = makeItem({ id: env.newId(), listId, title: clean, createdAt: env.now(), source });
  return {
    state: { ...state, items: [item, ...state.items] },
    result: { ok: true, item, added: true },
  };
}

/** Deletes items. The result holds the deleted items, so that {@link restoreItems} can undo it. */
export function deleteItems(
  state: State,
  ids: readonly string[],
): Change<{ deleted: number; items: Item[] }> {
  const remove = new Set(ids);
  const removed = state.items.filter((i) => remove.has(i.id));
  if (removed.length === 0) return { state, result: { deleted: 0, items: [] } };
  const items = state.items.filter((i) => !remove.has(i.id));
  return { state: { ...state, items }, result: { deleted: removed.length, items: removed } };
}

/**
 * Changes the status, rating, notes, tags or title of items. Several items can be changed at
 * once, except their title. `before` holds the changed items as they were, for undo.
 */
export function updateItems(
  state: State,
  ids: readonly string[],
  changes: ItemChanges,
): Change<Result<{ updated: number; before: Item[] }>> {
  const targets = new Set(ids);
  let title: string | undefined;
  if (changes.title !== undefined) {
    if (ids.length !== 1) return { state, result: fail("Rename one item at a time.") };
    title = normalizeTitle(changes.title);
    if (!title) return { state, result: fail("Give the item a title.") };
    const item = state.items.find((i) => i.id === ids[0]);
    const key = titleKey(title);
    if (
      item &&
      state.items.some(
        (i) => i.id !== item.id && i.listId === item.listId && titleKey(i.title) === key,
      )
    ) {
      return { state, result: fail(`“${title}” is already in this list.`) };
    }
  }

  const add = (changes.addTags ?? []).map(normalizeTag);
  const remove = new Set((changes.removeTags ?? []).map(normalizeTag));
  const before: Item[] = [];
  const items = state.items.map((item) => {
    if (!targets.has(item.id)) return item;
    const tags = [...(changes.tags ?? item.tags ?? []), ...add].filter(
      (t) => !remove.has(normalizeTag(t)),
    );
    const next = makeItem({
      ...item,
      title: title ?? item.title,
      status: changes.status ?? item.status,
      rating: changes.rating === null ? undefined : (changes.rating ?? item.rating),
      notes: changes.notes ?? item.notes,
      tags,
    });
    if (sameItem(item, next)) return item;
    before.push(item);
    return next;
  });
  return {
    state: before.length ? { ...state, items } : state,
    result: { ok: true, updated: before.length, before },
  };
}

/**
 * Moves items to another list. An item whose title the target list already holds stays where
 * it is and counts as skipped. `before` holds the moved items as they were, for undo.
 */
export function moveItems(
  state: State,
  ids: readonly string[],
  listId: string,
): Change<Result<{ moved: number; skipped: number; before: Item[] }>> {
  if (!state.lists.some((l) => l.id === listId)) {
    return { state, result: fail("That list no longer exists.") };
  }
  const targets = new Set(ids);
  const keys = new Set(
    state.items.filter((i) => i.listId === listId).map((i) => titleKey(i.title)),
  );
  const before: Item[] = [];
  let skipped = 0;
  const items = state.items.map((item) => {
    if (!targets.has(item.id) || item.listId === listId) return item;
    const key = titleKey(item.title);
    if (keys.has(key)) {
      skipped++;
      return item;
    }
    keys.add(key);
    before.push(item);
    return makeItem({ ...item, listId });
  });
  return {
    state: before.length ? { ...state, items } : state,
    result: { ok: true, moved: before.length, skipped, before },
  };
}

/**
 * Puts items back as they were: the undo of the changes above. An item that still exists is
 * replaced; a deleted one is inserted where its date puts it (the list is newest first). An
 * item whose list is gone, or whose title another item in its list now has, is skipped.
 */
export function restoreItems(
  state: State,
  restore: readonly Item[],
): Change<{ restored: number; skipped: number }> {
  const listIds = new Set(state.lists.map((l) => l.id));
  let items = [...state.items];
  let restored = 0;
  for (const item of restore) {
    const key = titleKey(item.title);
    const clash = items.some(
      (i) => i.id !== item.id && i.listId === item.listId && titleKey(i.title) === key,
    );
    if (!listIds.has(item.listId) || clash) continue;
    const index = items.findIndex((i) => i.id === item.id);
    if (index >= 0) {
      items[index] = item;
    } else {
      const at = items.findIndex((i) => i.createdAt < item.createdAt);
      items = at < 0 ? [...items, item] : [...items.slice(0, at), item, ...items.slice(at)];
    }
    restored++;
  }
  const changed =
    items.some((item, index) => item !== state.items[index]) || items.length !== state.items.length;
  return {
    state: changed ? { ...state, items } : state,
    result: { restored, skipped: restore.length - restored },
  };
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

/** Sets what a list holds, or with `null` that its items are not looked up. */
export function setListKind(
  state: State,
  id: string,
  kind: Kind | null,
): Change<Result<{ list: List }>> {
  const list = state.lists.find((l) => l.id === id);
  if (!list) return { state, result: fail("That list no longer exists.") };
  if ((list.kind ?? null) === kind) return { state, result: { ok: true, list } };
  const fields = { id: list.id, name: list.name, createdAt: list.createdAt };
  const next: List = kind ? { ...fields, kind } : fields;
  return {
    state: { ...state, lists: state.lists.map((l) => (l === list ? next : l)) },
    result: { ok: true, list: next },
  };
}

/**
 * Sets the details looked up for an item, or removes them with `null`. `before` holds the
 * item as it was, for undo.
 */
export function setInfo(
  state: State,
  itemId: string,
  info: Info | null,
): Change<Result<{ item: Item; before: Item[] }>> {
  const item = state.items.find((i) => i.id === itemId);
  if (!item) return { state, result: fail("That item no longer exists.") };
  const next = makeItem({ ...item, info: info ?? undefined });
  if (sameItem(item, next)) return { state, result: { ok: true, item, before: [] } };
  return {
    state: { ...state, items: state.items.map((i) => (i === item ? next : i)) },
    result: { ok: true, item: next, before: [item] },
  };
}
