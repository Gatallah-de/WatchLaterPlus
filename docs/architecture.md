# Architecture

WatchLater+ is a Manifest V3 Chrome extension built with [WXT](https://wxt.dev) and
TypeScript. Its code runs in separate JavaScript contexts that share no memory; the background
service worker owns the data and the others talk to it through messages.

```
 web page (only the tab you save from)    extension pages
┌──────────────────────────────┐   ┌──────────────┐   ┌──────────────┐
│ overlay: dialog and toast,   │   │    popup     │   │   options    │
│ injected on demand, closed   │   └──────┬───────┘   └──────┬───────┘
│ shadow root                  │          │ Request          │ Request
└────▲──────────────┬──────────┘          └────────┬─────────┘
     │ OverlayCall  │ Request                      │            storage.onChanged
┌────┴──────────────▼──────────────────────────────▼─────────┐  ──► pages re-render
│ background service worker                                   │
│   capture: context menu, shortcut ──┐                       │
│   handlers ─────────────────────────┴► store ──► core/ops   │
│   context menu, rebuilt when the lists change               │
└─────────────────────────────┬───────────────────────────────┘
                              ▼
                    chrome.storage.local  { state: State }
```

| Module                                    | Responsibility                                                                         | Uses browser APIs |
| ----------------------------------------- | -------------------------------------------------------------------------------------- | ----------------- |
| `core/schema`                             | Data model, version number, defaults, `Result` and `Change` types                      | no                |
| `core/migrate`                            | Reads any known version (stored data or backup) into the current model, repairing it   | no                |
| `core/ops`                                | Every change as a pure function `State → { state, result }`                            | no                |
| `core/text`, `core/source`                | Title clean-up and duplicate keys; validating the page an item came from               | no                |
| `core/csv`, `core/export`                 | CSV writing; export formats                                                            | no                |
| `store/store`                             | Read-change-write through a queue; migration on load; never overwrites unreadable data | via an interface  |
| `messaging/protocol`                      | Request, response and overlay types; validation of incoming requests                   | no                |
| `background/handlers`, `background/menus` | What each request does; menu entries from the lists                                    | no                |
| `background/capture`                      | Context menu clicks and the shortcut: save, show the overlay, or fall back             | via an interface  |
| `overlay/*`                               | The in-page dialog and toast                                                           | DOM, messages     |
| `entrypoints/*`                           | Wiring to Chrome: listeners, menus, injection, badges, pages                           | yes               |

Everything without browser APIs is unit-tested directly. The entry points and the overlay are
covered by the Playwright tests, which load the built extension into Chromium.

## Saving from pages

The extension has no content script and no host permissions, so installing it shows no
warning about reading sites. A context menu click or the keyboard shortcut (`commands`) grants
`activeTab` for that one tab, and `background/capture` then injects `/overlay.js` there with
`scripting.executeScript` and tells it what to show:

| Trigger                  | What happens                                                                                          | Where the overlay cannot be injected                      |
| ------------------------ | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Menu: _Add to → a list_  | The background saves the selection with the page's URL and title, the overlay shows a toast with Undo | Saved all the same; the toolbar badge confirms            |
| Menu: _New list…_        | The overlay asks for the name in a dialog                                                             | The options page asks, with the title and page in its URL |
| Shortcut (`Alt+Shift+S`) | The overlay reads the selection (also inside text fields) and asks for the list in a dialog           | Red badge: only the page itself can read its selection    |

Pages that cannot be injected are the browser's own pages, the Web Store and the PDF viewer.
The overlay sends its changes as ordinary `Request`s; the background validates them like any
other. It sits in a closed shadow root on its own element, so the page's styles do not reach
it and the page's scripts cannot read it, and it stops key events at the root so typing in it
does not trigger the page's shortcuts. Injecting it again for every save is harmless: it
registers itself once per page.

## Data

The state is one JSON object under the storage key `state`:

```ts
{ version: 5, lists: List[], items: Item[] }   // items newest first
List = { id, name, createdAt }                 // createdAt: ms since the epoch
Item = { id, listId, title, createdAt, source? }
Source = { url, title? }                       // url: http(s) only
```

**Invariants** (established by `migrate`, kept by `ops`): ids are unique; every item belongs to
an existing list; no list holds two items with the same title key (`core/text#titleKey`:
cleaned, case-folded, NFKC); at least one list exists; a source URL is http(s) without
credentials, so it is safe to show as a link. New list names must differ from existing ones
ignoring case (data from 1.x may still hold two lists with the same name; nothing merges them).

**Versions.** 3 is what 1.x wrote (key `rw_lists_v3`, plus an always-empty `settings`); 4 is
the same shape without `settings`; 5 adds the optional `source`. Each later change to the shape
gets a new version and a step in `migrate`. On load the store migrates `state` (rewriting it
only if migration changed it), or else moves 1.x data over and deletes the old key once the new
copy is saved. Data from a newer version is refused and left untouched, so going back to an
older build cannot damage it. JSON backups go through the same `migrate`, so 1.x backups
restore too.

**Why one writer.** Every change is read-change-write on a single object. Two such operations
that overlap both read the same state and the second write drops the first one's change; 1.x
lost 19 of 20 simultaneous saves this way. The store runs operations strictly one after
another, but a queue only orders work inside one JavaScript context, so only the background
worker owns a store. It keeps nothing in memory between operations because Chrome stops idle
workers.

## Testing

- **Unit tests** (Vitest) cover everything under `core`, `store`, `messaging` and `background`,
  with an in-memory storage area that answers asynchronously like `chrome.storage`.
- **End-to-end tests** (Playwright) load the extension into Chromium. They use a build made with
  `wxt build --mode e2e`, which differs from the production build in three ways: host access to
  `http://example.test/` so the overlay can be injected without a real click, an open shadow
  root so tests can reach the overlay, and a `__watchLaterPlusTest` hook in the background that
  runs what a menu click or the shortcut would, since neither can be triggered from outside the
  browser.
- **`scripts/check-manifest.mjs`** runs after every production build and fails it if the
  manifest asks for more than `activeTab`, `contextMenus`, `scripting` and `storage`, has host
  permissions or content scripts, or contains any of the e2e build's test aids.

## Conventions

- Pure functions return the same state object when nothing changed; the store skips the write.
- User-facing failures are values (`{ ok: false, error }`), not exceptions, across the
  message boundary. Pages show them inline.
- Text from pages is inserted with `textContent`/`append`, never as HTML.
- Explicit imports; WXT's auto-imports are off.

## Roadmap

Version 2.0 is M0 to M4. Each milestone is one pull request with green CI.

| Milestone | Scope                                                                                                                                                                                                                                                    | Status          |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| **M0**    | MIT `LICENSE` file                                                                                                                                                                                                                                       | done (#1)       |
| **M1**    | WXT, TypeScript, Vitest, ESLint, Prettier, Playwright and CI. Core logic ported with tests. One serialised writer; versioned data with migration from 1.x. Feature parity with 1.x and its bugs fixed                                                    | done (#2)       |
| **M2**    | Saving: keyboard shortcut next to the context menu; on-demand injection (`activeTab` + `scripting`) instead of the all-sites content script; in-page dialog and toast with Undo in a shadow root; the source page's URL and title saved (data version 5) | this PR         |
| **M3**    | Browsing: a side panel built with a small UI framework (Preact or Svelte); search and filters; status (to watch, in progress, done), rating, notes and tags; moving items between lists; bulk actions; undo; favicons next to sources                    | planned         |
| **M4**    | Details: cover, year and creator looked up from Open Library and AniList (no API key needed), optionally TMDB with the user's own key kept in extension storage; results cached; works offline                                                           | planned         |
| M5        | Import from Letterboxd and Goodreads; Markdown export; optional sync through `storage.sync`                                                                                                                                                              | later, optional |
| M6        | Firefox build, release workflow, store listing and privacy policy                                                                                                                                                                                        | later, optional |

Favicons moved from M2 to M3: showing a page's own favicon URL would make the extension's pages
request it from that site. M3 can show them through Chrome's `_favicon` service (the `favicon`
permission), which serves them from the browser's own cache, alongside the side panel.
