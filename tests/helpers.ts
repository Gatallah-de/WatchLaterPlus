import type { Env } from "../src/core/schema";
import type { KeyValueArea } from "../src/store/store";

/** Ids `id-1`, `id-2`, … and a clock that starts at `start` and ticks 1 ms per call. */
export function testEnv(start = 1_700_000_000_000): Env {
  let id = 0;
  let time = start;
  return { newId: () => `id-${++id}`, now: () => time++ };
}

/**
 * An in-memory storage area that, like chrome.storage, answers asynchronously: every call
 * yields to the event loop, so overlapping operations interleave as they would in Chrome.
 */
export function memoryArea(initial: Record<string, unknown> = {}) {
  const data = new Map<string, unknown>(Object.entries(structuredClone(initial)));
  const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
  const area: KeyValueArea & { data: Map<string, unknown>; writes: number } = {
    data,
    writes: 0,
    async get(key) {
      await tick();
      return data.has(key) ? { [key]: structuredClone(data.get(key)) } : {};
    },
    async set(items) {
      await tick();
      area.writes++;
      for (const [k, v] of Object.entries(items)) data.set(k, structuredClone(v));
    },
    async remove(key) {
      await tick();
      data.delete(key);
    },
  };
  return area;
}
