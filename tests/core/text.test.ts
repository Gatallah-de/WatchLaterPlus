import { describe, expect, it } from "vitest";
import {
  MAX_LIST_NAME_LENGTH,
  MAX_TITLE_LENGTH,
  cleanText,
  MAX_NOTES_LENGTH,
  MAX_TAGS,
  normalizeListName,
  normalizeNotes,
  normalizeTag,
  normalizeTags,
  normalizeTitle,
  safeFileName,
  titleKey,
  truncate,
} from "../../src/core/text";

describe("cleanText", () => {
  it("collapses every kind of whitespace, including no-break and ideographic spaces", () => {
    expect(cleanText(" a\u00A0b\u2002c\u3000d\n\te ")).toBe("a b c d e");
  });

  it("removes zero-width characters", () => {
    expect(cleanText("Du\u200Bne\uFEFF")).toBe("Dune");
  });

  it("normalizes to NFC", () => {
    expect(cleanText("Pokémon")).toBe("Pokémon");
  });
});

describe("truncate", () => {
  it("leaves short text alone", () => {
    expect(truncate("Dune", 10)).toBe("Dune");
  });

  it("cuts to the limit including the ellipsis", () => {
    expect(truncate("abcdefghij", 5)).toBe("abcd…");
  });

  it("never splits a surrogate pair", () => {
    expect(truncate("😀😀😀😀", 3)).toBe("😀😀…");
  });

  it("does not leave a space before the ellipsis", () => {
    expect(truncate("ab cd", 4)).toBe("ab…");
  });
});

describe("normalizeTitle", () => {
  it.each([
    ['"Dune"', "Dune"],
    ["„Dune“", "Dune"],
    ["«Dune»", "Dune"],
    ["(Dune)", "Dune"],
    ['“  "Dune"  ”', "Dune"],
    ['Dune"', "Dune"],
    ['"Dune', "Dune"],
  ])("unwraps %s", (input, expected) => {
    expect(normalizeTitle(input)).toBe(expected);
  });

  it.each([
    "(500) Days of Summer",
    '"Weird Al" Yankovic',
    "'71",
    "'Til Death",
    "Ocean's Eleven",
    "(a) and (b)",
    "Rock 'n' Roll",
  ])("keeps quotes and brackets that belong to %s", (title) => {
    expect(normalizeTitle(title)).toBe(title);
  });

  it("caps the length", () => {
    const title = normalizeTitle("x".repeat(500));
    expect(Array.from(title)).toHaveLength(MAX_TITLE_LENGTH);
    expect(title.endsWith("…")).toBe(true);
  });

  it("returns an empty string when only wrapping is left", () => {
    expect(normalizeTitle('  ""  ')).toBe("");
  });
});

describe("titleKey", () => {
  it("matches titles that differ only in case, wrapping, spacing or width", () => {
    expect(titleKey('  "DUNE"  ')).toBe(titleKey("dune"));
    expect(titleKey("ｄｕｎｅ")).toBe(titleKey("Dune"));
    expect(titleKey("Dune  Messiah")).toBe(titleKey("dune messiah"));
  });

  it("keeps different titles apart", () => {
    expect(titleKey("Dune")).not.toBe(titleKey("Dune Messiah"));
  });
});

describe("normalizeListName", () => {
  it("cleans and caps list names", () => {
    expect(normalizeListName("  To\u200B watch ")).toBe("To watch");
    expect(Array.from(normalizeListName("y".repeat(200)))).toHaveLength(MAX_LIST_NAME_LENGTH);
  });
});

describe("safeFileName", () => {
  it("replaces characters Windows forbids and keeps non-Latin letters", () => {
    expect(safeFileName('A/B: "C"?')).toBe("A_B_ _C__");
    expect(safeFileName("アニメ")).toBe("アニメ");
  });

  it("falls back when nothing is left", () => {
    expect(safeFileName("...")).toBe("export");
    expect(safeFileName("", "list")).toBe("list");
  });
});

describe("normalizeNotes", () => {
  it("cleans each line but keeps line breaks and one blank line between paragraphs", () => {
    expect(normalizeNotes("  First\u00A0 line \r\nsecond\u200B\n\n\n\n  Last  \n")).toBe(
      "First line\nsecond\n\nLast",
    );
  });

  it("returns an empty string for whitespace and limits the length", () => {
    expect(normalizeNotes(" \n \t ")).toBe("");
    expect(Array.from(normalizeNotes("x".repeat(MAX_NOTES_LENGTH + 5)))).toHaveLength(
      MAX_NOTES_LENGTH,
    );
  });
});

describe("tags", () => {
  it("lower-cases a tag and turns commas into spaces", () => {
    expect(normalizeTag("  Sci-Fi,Classic ")).toBe("sci-fi classic");
  });

  it("drops empty and repeated tags and keeps at most MAX_TAGS", () => {
    expect(normalizeTags(["Anime", " ", "anime", "ANIME ", "Rewatch"])).toEqual([
      "anime",
      "rewatch",
    ]);
    const many = Array.from({ length: MAX_TAGS + 3 }, (_, i) => `t${i}`);
    expect(normalizeTags(many)).toHaveLength(MAX_TAGS);
  });
});
