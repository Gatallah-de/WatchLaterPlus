import { browser } from "wxt/browser";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { Info } from "../core/info";
import type { ItemChanges } from "../core/item";
import { EMPTY_QUERY, allTags, queryItems, statusCounts, type Query } from "../core/query";
import { STATUS_LABELS, type Item, type State } from "../core/schema";
import { send } from "../messaging/client";
import { BulkBar, Filters } from "./Controls";
import { ItemRow } from "./ItemRow";
import { useCovers } from "./covers";
import { useLibrary } from "./library";
import { NoticeBar, type Notice } from "./Notice";
import { count } from "./text";

/** A change that can be undone: the items as they were before it. */
interface UndoEntry {
  readonly label: string;
  readonly items: readonly Item[];
}

const MAX_UNDO = 20;

/** What the panel can do to items. Each change can be undone with Ctrl+Z or the notice. */
export interface Actions {
  update(ids: readonly string[], changes: ItemChanges, label?: string): Promise<string | undefined>;
  move(ids: readonly string[], listId: string): Promise<void>;
  remove(ids: readonly string[]): Promise<void>;
  /** Applies looked-up details, or removes them with `null`. */
  choose(itemId: string, info: Info | null): Promise<void>;
  /** Looks the items up and applies exact matches. */
  lookUp(ids: readonly string[]): Promise<void>;
}

export function App() {
  const library = useLibrary();
  const [query, setQuery] = useState<Query>(EMPTY_QUERY);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [openId, setOpenId] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const undoStack = useRef<UndoEntry[]>([]);
  const searchBox = useRef<HTMLInputElement>(null);

  const state = library.status === "ready" ? library.state : undefined;
  const covers = useCovers(state);
  const shown = useMemo(() => (state ? queryItems(state, query) : []), [state, query]);

  // Forget selections and filters that point at things deleted elsewhere.
  useEffect(() => {
    if (!state) return;
    const ids = new Set(state.items.map((i) => i.id));
    setSelected((prev) => {
      const next = new Set([...prev].filter((id) => ids.has(id)));
      return next.size === prev.size ? prev : next;
    });
    setQuery((prev) => {
      const listGone = prev.listId !== undefined && !state.lists.some((l) => l.id === prev.listId);
      const tagGone = prev.tag !== undefined && !allTags(state).includes(prev.tag);
      if (!listGone && !tagGone) return prev;
      return {
        ...prev,
        ...(listGone && { listId: undefined }),
        ...(tagGone && { tag: undefined }),
      };
    });
  }, [state]);

  /* ------------------------------ changes ------------------------------ */

  function remember(label: string, items: readonly Item[], announce: boolean) {
    if (items.length === 0) return;
    const entry = { label, items };
    undoStack.current = [...undoStack.current.slice(1 - MAX_UNDO), entry];
    if (announce) setNotice({ message: label, onUndo: () => void undo(entry) });
  }

  function showError(message: string) {
    setNotice({ message, error: true });
  }

  async function undo(entry = undoStack.current.at(-1)) {
    if (!entry) {
      setNotice({ message: "Nothing to undo." });
      return;
    }
    undoStack.current = undoStack.current.filter((e) => e !== entry);
    const response = await send({ type: "restoreItems", items: [...entry.items] });
    if (!response.ok) {
      showError(response.error);
      return;
    }
    setNotice({
      message: response.skipped
        ? `Undone, except ${count(response.skipped, "item")} whose list is gone or holds the title again.`
        : `Undone: ${entry.label}`,
    });
  }

  const actions: Actions = {
    async update(ids, changes, label) {
      const response = await send({ type: "updateItems", ids: [...ids], changes });
      if (!response.ok) return response.error;
      const { updated, before } = response;
      const [first] = before;
      const fallback =
        updated === 1 && first ? `Changed “${first.title}”.` : `Changed ${count(updated, "item")}.`;
      // Bulk changes are announced with an Undo button; edits of one item are visible as made.
      remember(label ?? fallback, before, ids.length > 1);
      return undefined;
    },

    async move(ids, listId) {
      const response = await send({ type: "moveItems", ids: [...ids], listId });
      if (!response.ok) {
        showError(response.error);
        return;
      }
      const listName = state?.lists.find((l) => l.id === listId)?.name ?? "the list";
      const { moved, skipped, before } = response;
      const [first] = before;
      const what = moved === 1 && first ? `“${first.title}”` : count(moved, "item");
      const already = skipped ? ` ${count(skipped, "item")} already there stayed put.` : "";
      if (moved === 0) setNotice({ message: `Nothing moved.${already}` });
      else remember(`Moved ${what} to ${listName}.${already}`, before, true);
    },

    async remove(ids) {
      const response = await send({ type: "deleteItems", ids: [...ids] });
      if (!response.ok) {
        showError(response.error);
        return;
      }
      const [first] = response.items;
      const what =
        response.deleted === 1 && first ? `“${first.title}”` : count(response.deleted, "item");
      remember(`Deleted ${what}.`, response.items, true);
    },

    async choose(itemId, info) {
      const response = await send({ type: "setInfo", itemId, info });
      if (!response.ok) {
        showError(response.error);
        return;
      }
      const title = response.item.title;
      remember(
        info ? `Added details to “${title}”.` : `Removed the details of “${title}”.`,
        response.before,
        !info,
      );
    },

    async lookUp(ids) {
      setNotice({ message: `Looking up ${count(ids.length, "item")}…` });
      const response = await send({ type: "autoLookup", ids: [...ids] });
      if (!response.ok) {
        showError(response.error);
        return;
      }
      const { found, notFound, skipped, failed, error } = response;
      const parts = [`Found details for ${count(found, "item")}.`];
      if (notFound) parts.push(`No exact match for ${notFound}: open them to choose.`);
      if (skipped)
        parts.push(`${skipped} skipped (already looked up, or the list holds other things).`);
      if (error) parts.push(`${count(failed, "item")} not looked up: ${error}`);
      setNotice({ message: parts.join(" "), ...(error && { error: true }) });
    },
  };

  /* ------------------------------ keyboard ----------------------------- */

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const typing = !!target?.closest("input, textarea, select, [contenteditable]");
      if (event.key === "z" && (event.ctrlKey || event.metaKey) && !event.shiftKey && !typing) {
        event.preventDefault();
        void undo();
      } else if (event.key === "/" && !typing) {
        event.preventDefault();
        searchBox.current?.focus();
      } else if (event.key === "Escape" && !typing) {
        if (openId) setOpenId(null);
        else setSelected(new Set());
      }
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
    };
  });

  /* ------------------------------- render ------------------------------ */

  if (library.status === "loading") return <main class="panel" aria-busy="true" />;
  if (library.status === "error") {
    return (
      <main class="panel">
        <p class="status status--error" role="alert">
          Could not load your lists: {library.error}
        </p>
      </main>
    );
  }

  const listNames = new Map(library.state.lists.map((l) => [l.id, l.name]));
  const selectedIds = [...selected];

  return (
    <main class="panel">
      <Filters
        state={library.state}
        query={query}
        counts={statusCounts(library.state, query.listId)}
        tags={allTags(library.state)}
        searchBox={searchBox}
        onChange={setQuery}
      />

      <BulkBar
        state={library.state}
        shownIds={shown.map((i) => i.id)}
        selected={selected}
        onSelect={setSelected}
        onStatus={(status) =>
          void actions.update(
            selectedIds,
            { status },
            `Marked ${count(selectedIds.length, "item")} as ${STATUS_LABELS[status]}.`,
          )
        }
        onTag={(tag) =>
          void actions.update(
            selectedIds,
            { addTags: [tag] },
            `Tagged ${count(selectedIds.length, "item")} with “${tag}”.`,
          )
        }
        onMove={(listId) => void actions.move(selectedIds, listId)}
        onDelete={() => void actions.remove(selectedIds)}
        onLookUp={() => void actions.lookUp(selectedIds)}
      />

      {shown.length === 0 ? (
        <EmptyState state={library.state} />
      ) : (
        <ul class="items" aria-label="Saved items">
          {shown.map((item) => (
            <ItemRow
              key={item.id}
              item={item}
              lists={library.state.lists}
              covers={covers}
              listName={query.listId === undefined ? listNames.get(item.listId) : undefined}
              selected={selected.has(item.id)}
              open={openId === item.id}
              actions={actions}
              onSelect={(on) => {
                setSelected((prev) => {
                  const next = new Set(prev);
                  if (on) next.add(item.id);
                  else next.delete(item.id);
                  return next;
                });
              }}
              onToggle={() => {
                setOpenId((id) => (id === item.id ? null : item.id));
              }}
              onTag={(tag) => {
                setQuery((q) => ({ ...q, tag }));
              }}
            />
          ))}
        </ul>
      )}

      <footer class="panel__foot">
        <button
          type="button"
          class="mini"
          onClick={() => {
            void browser.runtime.openOptionsPage();
          }}
        >
          Lists, export and backup
        </button>
      </footer>

      <NoticeBar
        notice={notice}
        onClose={() => {
          setNotice(null);
        }}
      />
    </main>
  );
}

function EmptyState({ state }: { state: State }) {
  if (state.items.length > 0) {
    return <p class="empty">Nothing matches. Try other words or filters.</p>;
  }
  return (
    <p class="empty">
      Nothing saved yet. Select text on a page, then right-click it or press the WatchLater+
      shortcut (<kbd>Alt+Shift+S</kbd> unless you changed it).
    </p>
  );
}
