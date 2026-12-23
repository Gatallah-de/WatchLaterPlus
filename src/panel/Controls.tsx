import type { RefObject } from "preact";
import { useState } from "preact/hooks";
import { SORTS, SORT_LABELS, type Query, type Sort } from "../core/query";
import { STATUSES, STATUS_LABELS, isStatus, type State, type Status } from "../core/schema";
import { normalizeTag } from "../core/text";
import { count } from "./text";

/** Search, list, tag and sort controls, and the status tabs with their counts. */
export function Filters(props: {
  state: State;
  query: Query;
  counts: Record<Status | "all", number>;
  tags: readonly string[];
  searchBox: RefObject<HTMLInputElement | null>;
  onChange: (query: Query) => void;
}) {
  const { state, query, counts, tags, searchBox, onChange } = props;
  return (
    <header class="panel__head">
      <input
        ref={searchBox}
        type="search"
        class="search"
        aria-label="Search"
        placeholder="Search titles, notes, tags, sites"
        value={query.text}
        onInput={(e) => {
          onChange({ ...query, text: e.currentTarget.value });
        }}
      />
      <div class="filters">
        <select
          aria-label="List"
          value={query.listId ?? ""}
          onChange={(e) => {
            onChange({ ...query, listId: e.currentTarget.value || undefined });
          }}
        >
          <option value="">All lists</option>
          {state.lists.map((list) => (
            <option key={list.id} value={list.id}>
              {list.name}
            </option>
          ))}
        </select>
        {tags.length > 0 && (
          <select
            aria-label="Filter by tag"
            value={query.tag ?? ""}
            onChange={(e) => {
              onChange({ ...query, tag: e.currentTarget.value || undefined });
            }}
          >
            <option value="">Any tag</option>
            {tags.map((tag) => (
              <option key={tag} value={tag}>
                #{tag}
              </option>
            ))}
          </select>
        )}
        <select
          aria-label="Sort"
          value={query.sort}
          onChange={(e) => {
            onChange({ ...query, sort: e.currentTarget.value as Sort });
          }}
        >
          {SORTS.map((sort) => (
            <option key={sort} value={sort}>
              {SORT_LABELS[sort]}
            </option>
          ))}
        </select>
      </div>
      <div class="tabs" role="group" aria-label="Status">
        {[undefined, ...STATUSES].map((status) => (
          <button
            key={status ?? "all"}
            type="button"
            class="tab"
            aria-pressed={query.status === status}
            onClick={() => {
              onChange({ ...query, status });
            }}
          >
            {status ? STATUS_LABELS[status] : "All"}{" "}
            <span class="tab__count">{counts[status ?? "all"]}</span>
          </button>
        ))}
      </div>
    </header>
  );
}

/** "Select all" for the items shown, and what can be done to the selected ones. */
export function BulkBar(props: {
  state: State;
  shownIds: readonly string[];
  selected: ReadonlySet<string>;
  onSelect: (ids: ReadonlySet<string>) => void;
  onStatus: (status: Status) => void;
  onTag: (tag: string) => void;
  onMove: (listId: string) => void;
  onDelete: () => void;
  onLookUp: () => void;
}) {
  const { state, shownIds, selected, onSelect } = props;
  const allShown = shownIds.length > 0 && shownIds.every((id) => selected.has(id));
  const some = selected.size > 0;

  return (
    <div class="bulk" role="toolbar" aria-label="Selected items">
      <label class="bulk__all">
        <input
          type="checkbox"
          checked={allShown}
          indeterminate={some && !allShown}
          disabled={shownIds.length === 0}
          aria-label={allShown ? "Clear the selection" : "Select all shown items"}
          onChange={() => {
            onSelect(allShown ? new Set() : new Set([...selected, ...shownIds]));
          }}
        />
        <span>{some ? `${selected.size} selected` : count(shownIds.length, "item")}</span>
      </label>
      {some && (
        <div class="bulk__actions">
          <select
            aria-label="Set status"
            value=""
            onChange={(e) => {
              const value = e.currentTarget.value;
              e.currentTarget.value = "";
              if (isStatus(value)) props.onStatus(value);
            }}
          >
            <option value="" disabled>
              Status…
            </option>
            {STATUSES.map((status) => (
              <option key={status} value={status}>
                {STATUS_LABELS[status]}
              </option>
            ))}
          </select>
          <select
            aria-label="Move to"
            value=""
            onChange={(e) => {
              const value = e.currentTarget.value;
              e.currentTarget.value = "";
              if (value) props.onMove(value);
            }}
          >
            <option value="" disabled>
              Move to…
            </option>
            {state.lists.map((list) => (
              <option key={list.id} value={list.id}>
                {list.name}
              </option>
            ))}
          </select>
          <TagAdder onTag={props.onTag} />
          <button
            type="button"
            class="mini"
            title="Sends the titles to the lists' services and applies exact matches"
            onClick={props.onLookUp}
          >
            Find details
          </button>
          <button type="button" class="mini danger" onClick={props.onDelete}>
            Delete
          </button>
        </div>
      )}
    </div>
  );
}

function TagAdder({ onTag }: { onTag: (tag: string) => void }) {
  const [text, setText] = useState("");
  return (
    <form
      class="tag-adder"
      onSubmit={(e) => {
        e.preventDefault();
        const tag = normalizeTag(text);
        if (!tag) return;
        onTag(tag);
        setText("");
      }}
    >
      <input
        type="text"
        aria-label="Tag the selected items"
        placeholder="Add tag"
        maxLength={30}
        value={text}
        onInput={(e) => {
          setText(e.currentTarget.value);
        }}
      />
    </form>
  );
}
