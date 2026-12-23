/**
 * Settings, stored apart from the lists under their own key, so that backups never contain
 * the TMDB key and restoring a backup does not change them.
 */

export const SETTINGS_KEY = "settings";

export interface Settings {
  /** Look up new items as they are saved. Off unless the person turns it on. */
  readonly autoLookup: boolean;
  /** The person's own TMDB key; without one, movies and series are not looked up. */
  readonly tmdbKey: string;
}

export const DEFAULT_SETTINGS: Settings = { autoLookup: false, tmdbKey: "" };

/** Keys are short ASCII tokens; anything else is refused rather than sent to TMDB. */
export const TMDB_KEY_PATTERN = /^[A-Za-z0-9._-]{16,1024}$/;

export function parseSettings(raw: unknown): Settings {
  if (typeof raw !== "object" || raw === null) return DEFAULT_SETTINGS;
  const r = raw as Record<string, unknown>;
  return {
    autoLookup: r.autoLookup === true,
    tmdbKey: typeof r.tmdbKey === "string" && TMDB_KEY_PATTERN.test(r.tmdbKey) ? r.tmdbKey : "",
  };
}
