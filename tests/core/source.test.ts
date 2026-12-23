import { describe, expect, it } from "vitest";
import { MAX_SOURCE_TITLE_LENGTH, parseSource, sourceHost } from "../../src/core/source";

describe("parseSource", () => {
  it("keeps an http(s) URL and the cleaned page title", () => {
    expect(parseSource({ url: "https://example.com/a?b=1#c", title: "  Dune \n (2021) " })).toEqual(
      { url: "https://example.com/a?b=1#c", title: "Dune (2021)" },
    );
    expect(parseSource({ url: "http://example.com" })).toEqual({ url: "http://example.com/" });
  });

  it("leaves out an empty title", () => {
    expect(parseSource({ url: "https://example.com/", title: "  " })).toEqual({
      url: "https://example.com/",
    });
  });

  it.each([
    "javascript:alert(1)",
    "data:text/html,hi",
    "chrome://extensions",
    "file:///C:/secret.txt",
    "not a url",
    "",
  ])("refuses the URL %j", (url) => {
    expect(parseSource({ url, title: "x" })).toBeUndefined();
  });

  it.each([undefined, null, "https://example.com", 42, { title: "no url" }])(
    "refuses %j",
    (raw) => {
      expect(parseSource(raw)).toBeUndefined();
    },
  );

  it("removes credentials from the URL", () => {
    expect(parseSource({ url: "https://user:secret@example.com/x" })?.url).toBe(
      "https://example.com/x",
    );
  });

  it("refuses very long URLs and caps long titles", () => {
    expect(parseSource({ url: `https://example.com/${"a".repeat(3000)}` })).toBeUndefined();
    const title = parseSource({ url: "https://example.com", title: "t".repeat(500) })?.title;
    expect(Array.from(title ?? "")).toHaveLength(MAX_SOURCE_TITLE_LENGTH);
  });
});

describe("sourceHost", () => {
  it("shows the host without www.", () => {
    expect(sourceHost({ url: "https://www.imdb.com/title/tt1160419/" })).toBe("imdb.com");
    expect(sourceHost({ url: "https://de.wikipedia.org/wiki/Dune" })).toBe("de.wikipedia.org");
  });
});
