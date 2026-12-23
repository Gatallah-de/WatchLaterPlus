import { describe, expect, it } from "vitest";
import {
  NEW_LIST_MENU_ID,
  ROOT_MENU_ID,
  listIdFromMenu,
  menuEntries,
  menuSignature,
} from "../../src/background/menus";

const movies = { id: "movies", name: "Movies", createdAt: 1 };
const odd = { id: "a:b", name: "Odd id", createdAt: 2 };
const lists = [movies, odd];

describe("context menu", () => {
  it("has the root entry, one entry per list in order, then New list…", () => {
    expect(menuEntries(lists)).toEqual([
      { id: ROOT_MENU_ID, title: "Add to WatchLater+" },
      { id: "add:movies", parentId: ROOT_MENU_ID, title: "Movies" },
      { id: "add:a:b", parentId: ROOT_MENU_ID, title: "Odd id" },
      { id: NEW_LIST_MENU_ID, parentId: ROOT_MENU_ID, title: "New list…" },
    ]);
  });

  it("maps entries back to list ids", () => {
    expect(listIdFromMenu("add:movies")).toBe("movies");
    expect(listIdFromMenu("add:a:b")).toBe("a:b");
    expect(listIdFromMenu(NEW_LIST_MENU_ID)).toBeNull();
    expect(listIdFromMenu(7)).toBeNull();
  });

  it("changes its signature on renames, additions and reordering, not on timestamps", () => {
    const base = menuSignature(lists);
    expect(menuSignature(lists.map((l) => ({ ...l, createdAt: 99 })))).toBe(base);
    expect(menuSignature([...lists].reverse())).not.toBe(base);
    expect(menuSignature([{ ...movies, name: "Films" }, odd])).not.toBe(base);
    expect(menuSignature(lists.slice(0, 1))).not.toBe(base);
  });
});
