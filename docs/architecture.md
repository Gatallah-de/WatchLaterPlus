# Architecture

WatchLater+ is a Manifest V3 Chrome extension built with [WXT](https://wxt.dev) and
TypeScript. It runs in four JavaScript contexts that share no memory; the background service
worker owns the data and the others talk to it through messages.

```
 web page                          extension pages
┌──────────────────┐   ┌──────────────┐   ┌──────────────┐
│  content script  │   │    popup     │   │   options    │
│ (asks list name) │   └──────┬───────┘   └──────┬───────┘
└────────▲─────────┘          │ Request          │ Request          storage.onChanged
         │ TabRequest         └────────┬─────────┘                  ──► pages re-render
┌────────┴──────────────────────────────▼──────────────────────────┐
│ background service worker                                        │
│   handlers ──► store (one operation at a time) ──► core/ops      │
│   context menu, rebuilt when the lists change                    │
└───────────────────────────────┬──────────────────────────────────┘
                                ▼
                      chrome.storage.local  { state: State }
```

| Module                                    | Responsibility                                                                         | Uses browser APIs |
| ----------------------------------------- | -------------------------------------------------------------------------------------- | ----------------- |
| `core/schema`                             | Data model, version number, defaults, `Result` and `Change` types                      | no                |
| `core/migrate`                            | Reads any known version (stored data or backup) into the current model, repairing it   | no                |
| `core/ops`                                | Every change as a pure function `State → { state, result }`                            | no                |
| `core/text`, `core/csv`, `core/export`    | Title clean-up and duplicate keys; CSV writing; export formats                         | no                |
| `store/store`                             | Read-change-write through a queue; migration on load; never overwrites unreadable data | via an interface  |
| `messaging/protocol`                      | Request and response types, validation of incoming requests                            | no                |
| `background/handlers`, `background/menus` | What each request does; menu entries from the lists                                    | no                |
| `entrypoints/*`                           | Wiring to Chrome: listeners, menus, badges, DOM                                        | yes               |

Everything without browser APIs is unit-tested directly. The entry points are covered by the
Playwright tests, which load the built extension into Chromium.

## Data

The state is one JSON object under the storage key `state`:

```ts
{ version: 4, lists: List[], items: Item[] }   // items newest first
List = { id, name, createdAt }                 // createdAt: ms since the epoch
Item = { id, listId, title, createdAt }
```

**Invariants** (established by `migrate`, kept by `ops`): ids are unique; every item belongs to
an existing list; no list holds two items with the same title key (`core/text#titleKey`:
cleaned, case-folded, NFKC); at least one list exists. New list names must differ from existing
ones ignoring case (data from 1.x may still hold two lists with the same name; nothing merges them).

**Versions.** 3 is what 1.x wrote (key `rw_lists_v3`, plus an always-empty `settings`); 4 is
the same shape without `settings`. Each later change to the shape gets a new version and a
step in `migrate`. On load the store migrates `state` (rewriting it only if migration changed
it), or else moves 1.x data over and deletes the old key once the new copy is saved. Data from
a newer version is refused and left untouched, so going back to an older build cannot
damage it. JSON backups go through the same `migrate`, so 1.x backups restore too.

**Why one writer.** Every change is read-change-write on a single object. Two such operations
that overlap both read the same state and the second write drops the first one's change; 1.x
lost 19 of 20 simultaneous saves this way. The store runs operations strictly one after
another, but a queue only orders work inside one JavaScript context, so only the background
worker owns a store. It keeps nothing in memory between operations because Chrome stops idle
workers.

## Conventions

- Pure functions return the same state object when nothing changed; the store skips the write.
- User-facing failures are values (`{ ok: false, error }`), not exceptions, across the
  message boundary. Pages show them inline.
- Text from pages is inserted with `textContent`/`append`, never as HTML.
- Explicit imports; WXT's auto-imports are off.

## Roadmap

Version 2.0 is M0 to M4. Each milestone is one pull request with green CI.

| Milestone | Scope                                                                                                                                                                                                                                                                                                                                                               | Status          |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| **M0**    | MIT `LICENSE` file                                                                                                                                                                                                                                                                                                                                                  | PR #1           |
| **M1**    | WXT, TypeScript, Vitest, ESLint, Prettier, Playwright and CI. Core logic ported with tests. One serialised writer; versioned data with migration from 1.x. Feature parity with 1.x and its bugs fixed                                                                                                                                                               | this PR         |
| **M2**    | Saving: keyboard shortcut next to the context menu; the all-sites content script replaced by on-demand injection (`activeTab` + `scripting`), removing the "read and change all your data" warning; an in-page dialog and confirmation in a shadow root instead of `prompt` and the badge; source URL, page title and favicon saved with each item (data version 5) | planned         |
| **M3**    | Browsing: a side panel built with a small UI framework (Preact or Svelte); search and filters; status (to watch, in progress, done), rating, notes and tags; moving items between lists; bulk actions; undo                                                                                                                                                         | planned         |
| **M4**    | Details: cover, year and creator looked up from Open Library and AniList (no API key needed), optionally TMDB with the user's own key kept in extension storage; results cached; works offline                                                                                                                                                                      | planned         |
| M5        | Import from Letterboxd and Goodreads; Markdown export; optional sync through `storage.sync`                                                                                                                                                                                                                                                                         | later, optional |
| M6        | Firefox build, release workflow, store listing and privacy policy                                                                                                                                                                                                                                                                                                   | later, optional |
