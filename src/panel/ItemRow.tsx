import { useEffect, useRef, useState } from "preact/hooks";
import type { ItemChanges } from "../core/item";
import {
  MAX_RATING,
  STATUSES,
  STATUS_LABELS,
  statusOf,
  type Item,
  type List,
  type Rating,
} from "../core/schema";
import { infoLine } from "../core/info";
import { sourceHost } from "../core/source";
import { coverKey } from "../lookup/service";
import { MAX_NOTES_LENGTH, MAX_TAG_LENGTH, MAX_TITLE_LENGTH, normalizeTag } from "../core/text";
import type { Actions } from "./App";
import type { Covers } from "./covers";
import { DetailsField } from "./DetailsField";
import { faviconUrl } from "./favicon";

const RATINGS = Array.from({ length: MAX_RATING }, (_, i) => (i + 1) as Rating);

export function ItemRow(props: {
  item: Item;
  lists: readonly List[];
  covers: Covers;
  /** Shown when the panel lists items from all lists. */
  listName: string | undefined;
  selected: boolean;
  open: boolean;
  actions: Actions;
  onSelect: (selected: boolean) => void;
  onToggle: () => void;
  onTag: (tag: string) => void;
}) {
  const { item, listName, selected, open } = props;
  const status = statusOf(item);
  const editorId = `edit-${item.id}`;
  const cover = item.info ? props.covers.get(coverKey(item.info)) : undefined;

  return (
    <li class={`item item--${status}${selected ? " item--selected" : ""}`}>
      <div class="item__row">
        <input
          type="checkbox"
          checked={selected}
          aria-label={`Select “${item.title}”`}
          onChange={(e) => {
            props.onSelect(e.currentTarget.checked);
          }}
        />
        <span class="item__media">
          {cover ? (
            <img class="cover" src={cover} alt="" />
          ) : item.source ? (
            <img class="favicon" src={faviconUrl(item.source.url)} alt="" width={16} height={16} />
          ) : null}
        </span>
        <div class="item__main">
          <button
            type="button"
            class="item__title"
            aria-expanded={open}
            aria-controls={editorId}
            title={item.title}
            onClick={props.onToggle}
          >
            {item.title}
          </button>
          {item.info && infoLine(item.info) && <div class="item__info">{infoLine(item.info)}</div>}
          <div class="item__meta">
            {status !== "planned" && (
              <span class={`pill pill--${status}`}>{STATUS_LABELS[status]}</span>
            )}
            {item.rating && (
              <span class="stars" role="img" aria-label={`Rated ${item.rating} of ${MAX_RATING}`}>
                {"★".repeat(item.rating)}
              </span>
            )}
            {listName && <span>{listName}</span>}
            {item.source && (
              <a
                class="source"
                href={item.source.url}
                target="_blank"
                rel="noopener noreferrer"
                title={
                  item.source.title ? `${item.source.title}\n${item.source.url}` : item.source.url
                }
              >
                {sourceHost(item.source)}
              </a>
            )}
            {item.tags?.map((tag) => (
              <button
                key={tag}
                type="button"
                class="tag"
                title={`Show items tagged #${tag}`}
                onClick={() => {
                  props.onTag(tag);
                }}
              >
                #{tag}
              </button>
            ))}
            {item.notes && (
              <span class="has-notes" title={item.notes}>
                Notes
              </span>
            )}
          </div>
        </div>
      </div>
      {open && (
        <ItemEditor
          id={editorId}
          item={item}
          lists={props.lists}
          cover={cover}
          actions={props.actions}
        />
      )}
    </li>
  );
}

function ItemEditor({
  id,
  item,
  lists,
  cover,
  actions,
}: {
  id: string;
  item: Item;
  lists: readonly List[];
  cover: string | undefined;
  actions: Actions;
}) {
  const status = statusOf(item);
  const [error, setError] = useState<string | undefined>();
  const save = async (changes: ItemChanges) => {
    setError(await actions.update([item.id], changes));
  };

  return (
    <div id={id} class="editor" role="group" aria-label={`Edit “${item.title}”`}>
      <TextField
        label="Title"
        value={item.title}
        maxLength={MAX_TITLE_LENGTH}
        onCommit={(title) => save({ title })}
      />

      <div class="editor__field">
        <span class="editor__label" id={`${id}-status`}>
          Status
        </span>
        <div class="segmented" role="group" aria-labelledby={`${id}-status`}>
          {STATUSES.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={status === s}
              onClick={() => void save({ status: s })}
            >
              {STATUS_LABELS[s]}
            </button>
          ))}
        </div>
      </div>

      <div class="editor__field">
        <span class="editor__label" id={`${id}-rating`}>
          Rating
        </span>
        <div class="rating" role="group" aria-labelledby={`${id}-rating`}>
          {RATINGS.map((r) => (
            <button
              key={r}
              type="button"
              class={item.rating && r <= item.rating ? "star star--on" : "star"}
              aria-pressed={item.rating === r}
              aria-label={`${r} of ${MAX_RATING}`}
              title={item.rating === r ? "Remove the rating" : `Rate ${r} of ${MAX_RATING}`}
              onClick={() => void save({ rating: item.rating === r ? null : r })}
            >
              ★
            </button>
          ))}
        </div>
      </div>

      <DetailsField
        item={item}
        list={lists.find((l) => l.id === item.listId)}
        cover={cover}
        actions={actions}
      />

      <TagsField id={`${id}-tags`} tags={item.tags ?? []} onChange={(changes) => save(changes)} />

      <TextField
        label="Notes"
        value={item.notes ?? ""}
        multiline
        maxLength={MAX_NOTES_LENGTH}
        onCommit={(notes) => save({ notes })}
      />

      <div class="editor__field editor__foot">
        <label>
          <span class="editor__label">List</span>
          <select
            value={item.listId}
            onChange={(e) => {
              void actions.move([item.id], e.currentTarget.value);
            }}
          >
            {lists.map((list) => (
              <option key={list.id} value={list.id}>
                {list.name}
              </option>
            ))}
          </select>
        </label>
        <button type="button" class="mini danger" onClick={() => void actions.remove([item.id])}>
          Delete
        </button>
      </div>

      {error && (
        <p class="status status--error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * A text box that saves when it loses focus (or on Enter, for one line). While it is not
 * being edited it follows the stored value, which may change in another window.
 */
function TextField(props: {
  label: string;
  value: string;
  maxLength: number;
  multiline?: boolean;
  onCommit: (value: string) => Promise<void>;
}) {
  const { label, value, maxLength, multiline } = props;
  const [draft, setDraft] = useState(value);
  const editing = useRef(false);
  useEffect(() => {
    if (!editing.current) setDraft(value);
  }, [value]);

  const commit = () => {
    editing.current = false;
    if (draft !== value) void props.onCommit(draft);
  };
  const shared = {
    value: draft,
    maxLength,
    onFocus: () => {
      editing.current = true;
    },
    onBlur: commit,
  };

  return (
    <label class="editor__field">
      <span class="editor__label">{label}</span>
      {multiline ? (
        <textarea
          {...shared}
          rows={3}
          placeholder="Where you heard of it, who recommended it…"
          onInput={(e) => {
            setDraft(e.currentTarget.value);
          }}
        />
      ) : (
        <input
          {...shared}
          type="text"
          onInput={(e) => {
            setDraft(e.currentTarget.value);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") {
              setDraft(value);
              editing.current = false;
            }
          }}
        />
      )}
    </label>
  );
}

function TagsField({
  id,
  tags,
  onChange,
}: {
  id: string;
  tags: readonly string[];
  onChange: (changes: ItemChanges) => Promise<void>;
}) {
  const [text, setText] = useState("");
  const add = () => {
    const added = text.split(",").map(normalizeTag).filter(Boolean);
    setText("");
    if (added.length) void onChange({ addTags: added });
  };

  return (
    <div class="editor__field">
      <label class="editor__label" for={id}>
        Tags
      </label>
      <div class="tags-input">
        {tags.map((tag) => (
          <span key={tag} class="tag tag--removable">
            #{tag}
            <button
              type="button"
              aria-label={`Remove tag ${tag}`}
              onClick={() => void onChange({ removeTags: [tag] })}
            >
              ×
            </button>
          </span>
        ))}
        <input
          id={id}
          type="text"
          placeholder={tags.length ? "" : "Add tags, separated by commas"}
          maxLength={MAX_TAG_LENGTH * 4}
          value={text}
          onInput={(e) => {
            setText(e.currentTarget.value);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              add();
            } else if (e.key === "Backspace" && !text && tags.length) {
              const last = tags.at(-1);
              if (last) void onChange({ removeTags: [last] });
            }
          }}
          onBlur={add}
        />
      </div>
    </div>
  );
}
