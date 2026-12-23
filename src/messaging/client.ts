import { browser } from "wxt/browser";
import { fail } from "../core/schema";
import { STATE_KEY } from "../store/store";
import type { Request, Response } from "./protocol";

/** Sends a request to the background worker. Never throws: failures come back as `ok: false`. */
export async function send<R extends Request>(request: R): Promise<Response<R>> {
  try {
    const response = await browser.runtime.sendMessage<R, Response<R> | undefined>(request);
    return response ?? fail("The extension did not answer. Please try again.");
  } catch (error) {
    return fail(error instanceof Error ? error.message : String(error));
  }
}

/**
 * Calls `listener` whenever the stored data changes, from any page or the context menu.
 * Returns a function that stops listening.
 */
export function onDataChanged(listener: () => void): () => void {
  const onChanged = (changes: Record<string, unknown>, areaName: string) => {
    if (areaName === "local" && STATE_KEY in changes) listener();
  };
  browser.storage.onChanged.addListener(onChanged);
  return () => {
    browser.storage.onChanged.removeListener(onChanged);
  };
}
