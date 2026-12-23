/** The web page an item was saved from. */

import { cleanText, truncate } from "./text";

export interface Source {
  /** An http(s) URL. */
  readonly url: string;
  /** The page's title, if it had one. */
  readonly title?: string;
}

export const MAX_URL_LENGTH = 2048;
export const MAX_SOURCE_TITLE_LENGTH = 200;

/**
 * A {@link Source} from untrusted input (a message, stored data, a backup), or undefined if
 * there is no usable http(s) URL. Other schemes are refused because the URL becomes a link
 * in the extension's pages: `javascript:` or `data:` must never get there.
 */
export function parseSource(raw: unknown): Source | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const { url, title } = raw as Record<string, unknown>;
  const href = typeof url === "string" ? httpUrl(url) : undefined;
  if (!href) return undefined;
  const cleanTitle = typeof title === "string" ? cleanText(title) : "";
  return cleanTitle
    ? { url: href, title: truncate(cleanTitle, MAX_SOURCE_TITLE_LENGTH) }
    : { url: href };
}

function httpUrl(text: string): string | undefined {
  let parsed: URL;
  try {
    parsed = new URL(text.trim());
  } catch {
    return undefined;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return undefined;
  // Credentials in a URL are never worth keeping in a list or a backup.
  parsed.username = "";
  parsed.password = "";
  return parsed.href.length <= MAX_URL_LENGTH ? parsed.href : undefined;
}

/** "example.com" for showing next to a title; the "www." prefix is left out. */
export function sourceHost(source: Source): string {
  return new URL(source.url).hostname.replace(/^www\./, "");
}
