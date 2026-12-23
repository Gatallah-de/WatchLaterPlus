/** Reads and writes the settings, one change at a time (see store.ts for why). */

import { SETTINGS_KEY, parseSettings, type Settings } from "../core/settings";
import type { KeyValueArea } from "./store";

export interface SettingsStore {
  read(): Promise<Settings>;
  update(changes: Partial<Settings>): Promise<Settings>;
}

export function createSettingsStore(area: KeyValueArea): SettingsStore {
  let tail: Promise<unknown> = Promise.resolve();
  const read = async () => parseSettings((await area.get(SETTINGS_KEY))[SETTINGS_KEY]);
  return {
    read,
    update(changes) {
      const run = tail.then(async () => {
        const next = parseSettings({ ...(await read()), ...changes });
        await area.set({ [SETTINGS_KEY]: next });
        return next;
      });
      tail = run.catch(() => undefined);
      return run;
    },
  };
}
