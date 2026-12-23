/** The cover copies kept on the device, read straight from storage (only the background writes them). */

import { useEffect, useState } from "preact/hooks";
import { browser } from "wxt/browser";
import type { State } from "../core/schema";
import { COVER_PREFIX, coverKey } from "../lookup/service";

export type Covers = ReadonlyMap<string, string>;

/** Data URLs by {@link coverKey}, for the items of `state` that have details. */
export function useCovers(state: State | undefined): Covers {
  const [covers, setCovers] = useState<Covers>(new Map());
  const keys = state
    ? [...new Set(state.items.flatMap((i) => (i.info ? [coverKey(i.info)] : [])))]
    : [];
  const signature = keys.join("\n");

  useEffect(() => {
    let current = true;
    const load = async () => {
      const stored = keys.length ? await browser.storage.local.get(keys) : {};
      const next = new Map<string, string>();
      for (const [key, value] of Object.entries(stored)) {
        if (typeof value === "string" && value.startsWith("data:image/")) next.set(key, value);
      }
      if (current) setCovers(next);
    };
    void load();
    const onChanged = (changes: Record<string, unknown>, area: string) => {
      if (area === "local" && Object.keys(changes).some((k) => k.startsWith(COVER_PREFIX))) {
        void load();
      }
    };
    browser.storage.onChanged.addListener(onChanged);
    return () => {
      current = false;
      browser.storage.onChanged.removeListener(onChanged);
    };
    // The keys are compared by their joined signature.
  }, [signature]);

  return covers;
}
