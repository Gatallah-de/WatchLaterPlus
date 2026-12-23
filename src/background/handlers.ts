/** What the background worker does for each {@link Request}. No browser APIs: testable as is. */

import {
  addItem,
  createList,
  deleteItems,
  deleteList,
  moveItems,
  restoreItems,
  setInfo,
  setListKind,
  updateItems,
} from "../core/ops";
import { fail, type Change, type Env, type Item, type List, type Result } from "../core/schema";
import type { Source } from "../core/source";
import { parseRequest, type Request, type Response } from "../messaging/protocol";
import type { Store } from "../store/store";

/** Creates a list and, if given, saves a title (with the page it came from) to it, as one change. */
export function createListWithTitle(
  store: Store,
  env: Env,
  name: string,
  title?: string,
  source?: Source,
): Promise<Result<{ list: List; item?: Item }>> {
  return store.update((state): Change<Result<{ list: List; item?: Item }>> => {
    const created = createList(state, name, env);
    if (!created.result.ok || title === undefined) return created;
    const { list } = created.result;
    const added = addItem(created.state, { listId: list.id, title, source }, env);
    return {
      state: added.state,
      result: added.result.ok ? { ok: true, list, item: added.result.item } : { ok: true, list },
    };
  });
}

export function createHandler(store: Store, env: Env) {
  async function run(request: Request): Promise<Response> {
    switch (request.type) {
      case "getState":
        return { ok: true, state: await store.read() };
      case "createList":
        return createListWithTitle(store, env, request.name, request.addTitle, request.source);
      case "addItem":
        return store.update((s) => addItem(s, request, env));
      case "deleteItems": {
        const result = await store.update((s) => deleteItems(s, request.ids));
        return { ok: true, ...result };
      }
      case "updateItems":
        return store.update((s) => updateItems(s, request.ids, request.changes));
      case "moveItems":
        return store.update((s) => moveItems(s, request.ids, request.listId));
      case "restoreItems": {
        const result = await store.update((s) => restoreItems(s, request.items));
        return { ok: true, ...result };
      }
      case "setListKind":
        return store.update((s) => setListKind(s, request.id, request.kind));
      case "setInfo":
        return store.update((s) => setInfo(s, request.itemId, request.info));
      case "deleteList":
        return store.update((s) => deleteList(s, request));
      case "importState": {
        const result = await store.replace(request.data);
        return result.ok
          ? { ok: true, lists: result.state.lists.length, items: result.state.items.length }
          : result;
      }
    }
  }

  /** Never throws: failures become `{ ok: false, error }` for the sender to show. */
  return async function handle(message: unknown): Promise<Response> {
    const request = parseRequest(message);
    if (!request) return fail("Unknown request.");
    try {
      return await run(request);
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error));
    }
  };
}
