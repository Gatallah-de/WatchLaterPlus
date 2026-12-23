import { describe, expect, it } from "vitest";
import {
  allListsCsv,
  backupFileName,
  backupJson,
  listCsv,
  listCsvFileName,
} from "../../src/core/export";
import { migrate } from "../../src/core/migrate";
import { STATE_VERSION, type State } from "../../src/core/schema";
import { testEnv } from "../helpers";

const state: State = {
  version: STATE_VERSION,
  lists: [
    { id: "m", name: "Movies", createdAt: 0 },
    { id: "b", name: "Books", createdAt: 0 },
  ],
  items: [
    { id: "3", listId: "b", title: "Dune, Part One", createdAt: Date.UTC(2026, 0, 3) },
    {
      id: "2",
      listId: "m",
      title: "=cmd",
      createdAt: Date.UTC(2026, 0, 2),
      source: { url: "https://example.com/x,y", title: "Example" },
    },
    {
      id: "1",
      listId: "m",
      title: "Alien",
      createdAt: Date.UTC(2026, 0, 1),
      status: "done",
      rating: 4,
      notes: "Saw it twice.\nStill scary.",
      tags: ["sci-fi", "horror"],
    },
  ],
};

const BOM = String.fromCharCode(0xfeff);

describe("exports", () => {
  it("exports one list, newest first, with the source page and the details", () => {
    expect(listCsv(state, "m").split("\r\n")).toEqual([
      `${BOM}title,added,source,status,rating,tags,notes`,
      `'=cmd,2026-01-02T00:00:00.000Z,"https://example.com/x,y",Planned,,,`,
      'Alien,2026-01-01T00:00:00.000Z,,Done,4,"sci-fi, horror","Saw it twice.\nStill scary."',
      "",
    ]);
  });

  it("exports all lists grouped in list order", () => {
    const lines = allListsCsv(state).split("\r\n");
    expect(lines.slice(0, 4)).toEqual([
      `${BOM}list,title,added,source,status,rating,tags,notes`,
      `Movies,'=cmd,2026-01-02T00:00:00.000Z,"https://example.com/x,y",Planned,,,`,
      'Movies,Alien,2026-01-01T00:00:00.000Z,,Done,4,"sci-fi, horror","Saw it twice.\nStill scary."',
      'Books,"Dune, Part One",2026-01-03T00:00:00.000Z,,Planned,,,',
    ]);
  });

  it("writes a backup that reads back to the same state", () => {
    const result = migrate(JSON.parse(backupJson(state)), testEnv());
    expect(result).toEqual({ ok: true, state });
  });

  it("names files by local date and list name", () => {
    expect(backupFileName(new Date(2026, 11, 3))).toBe("watchlater-plus-backup-2026-12-03.json");
    expect(listCsvFileName("Movies: 2026")).toBe("Movies_ 2026.csv");
  });
});
