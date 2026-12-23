/** The side panel's view of the data: loaded from the background, reloaded on every change. */

import { useEffect, useState } from "preact/hooks";
import type { State } from "../core/schema";
import { onDataChanged, send } from "../messaging/client";

export type Library =
  { status: "loading" } | { status: "ready"; state: State } | { status: "error"; error: string };

export function useLibrary(): Library {
  const [library, setLibrary] = useState<Library>({ status: "loading" });
  useEffect(() => {
    let latest = 0;
    const load = async () => {
      const ticket = ++latest;
      const response = await send({ type: "getState" });
      if (ticket !== latest) return; // a newer load started meanwhile; its answer wins
      setLibrary(
        response.ok
          ? { status: "ready", state: response.state }
          : { status: "error", error: response.error },
      );
    };
    void load();
    return onDataChanged(() => void load());
  }, []);
  return library;
}
