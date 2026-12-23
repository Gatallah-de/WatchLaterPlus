/** Text clean-up for titles and list names. Pure functions, no browser APIs. */

export const MAX_TITLE_LENGTH = 120;
export const MAX_LIST_NAME_LENGTH = 60;

/** Zero-width characters that ride along when text is copied from web pages. */
const ZERO_WIDTH = /[\u200B-\u200D\u2060\uFEFF]/g;

/** Pairs a whole selection is often wrapped in: `"Dune"`, `„Dune“`, `(Dune)`. */
const WRAPPER_PAIRS: ReadonlyMap<string, string> = new Map([
  ['"', '"'],
  ["'", "'"],
  ["“", "”"],
  ["‘", "’"],
  ["„", "“"],
  ["‚", "‘"],
  ["«", "»"],
  ["»", "«"],
  ["(", ")"],
  ["[", "]"],
  ["{", "}"],
]);

/** Quote marks that are never apostrophes, so a lone one at the end is safe to drop. */
const DOUBLE_QUOTES = /["“”„«»]/g;

/**
 * Unicode NFC, zero-width characters removed, every whitespace run (including no-break and
 * ideographic spaces) collapsed to one space, trimmed.
 */
export function cleanText(input: string): string {
  return input.normalize("NFC").replace(ZERO_WIDTH, "").replace(/\s+/g, " ").trim();
}

/** Shortens to at most `max` code points, ending in "…" when something was cut. */
export function truncate(text: string, max: number): string {
  const chars = Array.from(text);
  if (chars.length <= max) return text;
  return chars
    .slice(0, max - 1)
    .join("")
    .trimEnd()
    .concat("…");
}

/**
 * Removes quotes or brackets around the whole selection, but keeps the ones that belong to
 * the title: "(500) Days of Summer" and `"Weird Al" Yankovic` stay as they are, while
 * `"Dune"`, `„Dune“`, `(Dune)` and a half-selected `Dune"` become "Dune".
 */
function unwrap(text: string): string {
  let t = text;
  for (;;) {
    const first = t.at(0);
    const close = first === undefined ? undefined : WRAPPER_PAIRS.get(first);
    if (t.length < 2 || close === undefined || !t.endsWith(close)) break;
    const inner = t.slice(1, -1).trim();
    // "(a) and (b)": the outer brackets are not a pair, so leave them.
    if (!isBalanced(inner, first ?? "", close)) break;
    t = inner;
  }
  // A single stray double quote at either end comes from a partial selection. Single quotes
  // are left alone: "'71" and "'Til Death" start with an apostrophe.
  const quotes = t.match(DOUBLE_QUOTES) ?? [];
  if (quotes.length === 1) t = t.replace(/^["“”„«»]\s*|\s*["“”„«»]$/g, "");
  return t;
}

function isBalanced(text: string, open: string, close: string): boolean {
  if (open === close) return true;
  let depth = 0;
  for (const ch of text) {
    if (ch === open) depth++;
    else if (ch === close && --depth < 0) return false;
  }
  return depth === 0;
}

/** The form a title is stored in. Returns "" when nothing usable is left. */
export function normalizeTitle(input: string): string {
  return truncate(unwrap(cleanText(input)), MAX_TITLE_LENGTH);
}

/** Comparison key for duplicate detection: also folds case and full-width forms. */
export function titleKey(title: string): string {
  return normalizeTitle(title).normalize("NFKC").toLowerCase();
}

export function normalizeListName(input: string): string {
  return truncate(cleanText(input), MAX_LIST_NAME_LENGTH);
}

export const MAX_NOTES_LENGTH = 2000;
export const MAX_TAG_LENGTH = 30;
export const MAX_TAGS = 10;

/**
 * Notes keep their line breaks: each line is cleaned like a title, at most one blank line is
 * kept between paragraphs, and the whole is trimmed. Returns "" when nothing is left.
 */
export function normalizeNotes(input: string): string {
  const lines = input
    .normalize("NFC")
    .replace(ZERO_WIDTH, "")
    .split(/\r\n|\r|\n/)
    .map((line) => line.replace(/\s+/g, " ").trim());
  return truncate(
    lines
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim(),
    MAX_NOTES_LENGTH,
  );
}

/** Tags are lower case, without commas (they separate tags when typed), and short. */
export function normalizeTag(input: string): string {
  return truncate(cleanText(input.replace(/,/g, " ")).toLowerCase(), MAX_TAG_LENGTH);
}

/** Cleaned, without empty or repeated tags, in the order given, at most {@link MAX_TAGS}. */
export function normalizeTags(input: readonly string[]): string[] {
  const tags = new Set<string>();
  for (const raw of input) {
    const tag = normalizeTag(raw);
    if (tag) tags.add(tag);
  }
  return [...tags].slice(0, MAX_TAGS);
}

/** A file name that is safe on Windows, macOS and Linux, keeping non-Latin letters. */
export function safeFileName(name: string, fallback = "export"): string {
  const cleaned = cleanText(name)
    // eslint-disable-next-line no-control-regex -- control characters are exactly what is removed
    .replace(/[\\/:*?"<>|\u0000-\u001F]/g, "_")
    .replace(/^\.+/, "");
  return cleaned || fallback;
}
