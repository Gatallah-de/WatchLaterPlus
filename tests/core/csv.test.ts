import { describe, expect, it } from "vitest";
import { escapeCell, toCsv } from "../../src/core/csv";

describe("escapeCell", () => {
  it("leaves plain text alone", () => {
    expect(escapeCell("Dune")).toBe("Dune");
  });

  it("quotes commas, quotes, line breaks and outer spaces", () => {
    expect(escapeCell("a,b")).toBe('"a,b"');
    expect(escapeCell('say "hi"')).toBe('"say ""hi"""');
    expect(escapeCell("a\nb")).toBe('"a\nb"');
    expect(escapeCell(" a")).toBe('" a"');
  });

  it.each(["=1+1", "+1", "-1", "@SUM(A1)", "\tx", '=HYPERLINK("http://x")'])(
    "turns formula-like %j into text",
    (value) => {
      expect(escapeCell(value).replace(/^"/, "").startsWith("'")).toBe(true);
    },
  );
});

describe("toCsv", () => {
  const columns = [
    { header: "title", value: (r: { t: string }) => r.t },
    { header: "len", value: (r: { t: string }) => String(r.t.length) },
  ];

  it("writes a header, CRLF line endings and a BOM by default", () => {
    expect(toCsv([{ t: "Dune" }, { t: "a,b" }], columns)).toBe(
      '\uFEFFtitle,len\r\nDune,4\r\n"a,b",3\r\n',
    );
  });

  it("can leave out the BOM", () => {
    expect(toCsv([], columns, { bom: false })).toBe("title,len\r\n");
  });
});
