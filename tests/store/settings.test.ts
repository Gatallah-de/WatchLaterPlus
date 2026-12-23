import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, SETTINGS_KEY, parseSettings } from "../../src/core/settings";
import { createSettingsStore } from "../../src/store/settings";
import { memoryArea } from "../helpers";

describe("settings", () => {
  it("defaults to no automatic lookups and no key", async () => {
    expect(await createSettingsStore(memoryArea()).read()).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings({ autoLookup: "yes", tmdbKey: "has spaces in it!!" })).toEqual(
      DEFAULT_SETTINGS,
    );
  });

  it("keeps every one of several overlapping changes", async () => {
    const area = memoryArea();
    const store = createSettingsStore(area);
    await Promise.all([
      store.update({ autoLookup: true }),
      store.update({ tmdbKey: "0123456789abcdef0123456789abcdef" }),
    ]);
    expect(area.data.get(SETTINGS_KEY)).toEqual({
      autoLookup: true,
      tmdbKey: "0123456789abcdef0123456789abcdef",
    });
  });
});
