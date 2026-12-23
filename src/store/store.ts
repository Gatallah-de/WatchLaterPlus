/**
 * The only code that reads or writes the stored state.
 *
 * Every operation reads the current state, applies a pure change from `core/ops` and writes
 * the result back. Operations run one at a time, in the order they were requested, so two
 * changes can never both read the same state and overwrite each other's result (the 1.x
 * extension lost all but one of 20 simultaneous saves this way).
 *
 * The queue only orders work inside one JavaScript context, so exactly one context may own a
 * store: the background service worker. The side panel and options page change data by sending it
 * messages. Nothing is cached in memory, because the browser stops idle service workers.
 */

import { migrate } from "../core/migrate";
import { defaultState, type Change, type Env, type Result, type State } from "../core/schema";

export const STATE_KEY = "state";
/** Where the 1.x extension kept its data. */
export const LEGACY_KEY = "rw_lists_v3";

/** The part of `chrome.storage.local` the store needs. */
export interface KeyValueArea {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(key: string): Promise<void>;
}

/** The stored state cannot be used, for example because a newer version wrote it. */
export class UnreadableStateError extends Error {
  override name = "UnreadableStateError";
}

export interface Store {
  read(): Promise<State>;
  /** Applies `change` to the current state and saves the result if it differs. */
  update<R>(change: (state: State) => Change<R>): Promise<R>;
  /** Replaces all data with a backup (any known version). The current data is kept on failure. */
  replace(data: unknown): Promise<Result<{ state: State }>>;
}

export function createStore(area: KeyValueArea, env: Env): Store {
  let tail: Promise<unknown> = Promise.resolve();

  function exclusive<T>(task: () => Promise<T>): Promise<T> {
    const run = tail.then(task);
    tail = run.catch(() => undefined);
    return run;
  }

  async function load(): Promise<State> {
    const stored = (await area.get(STATE_KEY))[STATE_KEY];
    if (stored !== undefined) {
      const migrated = migrate(stored, env);
      // Never overwrite data this version cannot read: a newer version may still need it.
      if (!migrated.ok) throw new UnreadableStateError(migrated.error);
      if (JSON.stringify(migrated.state) !== JSON.stringify(stored)) {
        await area.set({ [STATE_KEY]: migrated.state });
      }
      return migrated.state;
    }

    const legacy = (await area.get(LEGACY_KEY))[LEGACY_KEY];
    const migrated = legacy === undefined ? undefined : migrate(legacy, env);
    const state = migrated?.ok ? migrated.state : defaultState(env);
    await area.set({ [STATE_KEY]: state });
    // Only after the new copy is saved, and only if it was read: unreadable 1.x data stays.
    if (migrated?.ok) await area.remove(LEGACY_KEY);
    return state;
  }

  return {
    read: () => exclusive(load),

    update: (change) =>
      exclusive(async () => {
        const current = await load();
        const { state, result } = change(current);
        if (state !== current) await area.set({ [STATE_KEY]: state });
        return result;
      }),

    replace: (data) =>
      exclusive(async () => {
        const migrated = migrate(data, env);
        if (migrated.ok) await area.set({ [STATE_KEY]: migrated.state });
        return migrated;
      }),
  };
}
