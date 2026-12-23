# Architecture

WatchLater+ is a Manifest V3 Chrome extension built with [WXT](https://wxt.dev) and
TypeScript. Its code runs in separate JavaScript contexts that share no memory; the background
service worker owns the data and the others talk to it through messages.

```
 web page (only the tab you save from)    extension pages
┌──────────────────────────────┐   ┌──────────────┐   ┌──────────────┐
│ overlay: dialog and toast,   │   │  side panel  │   │   options    │
│ injected on demand, closed   │   └──────┬───────┘   └──────┬───────┘
│ shadow root                  │          │ Request          │ Request
└────▲──────────────┬──────────┘          └────────┬─────────┘
     │ OverlayCall  │ Request                      │            storage.onChanged
┌────┴──────────────▼──────────────────────────────▼─────────┐  ──► pages re-render
│ background service worker                                   │
│   capture: context menu, shortcut ──┐                       │
│   handlers ─────────────────────────┴► store ──► core/ops   │
│      └► lookup ──► Open Library, AniList, TMDB (on request)  │
│   context menu, rebuilt when the lists change               │
└─────────────────────────────┬───────────────────────────────┘
                              ▼
   chrome.storage.local  { state, settings, lookup:…, cover:… }
```

| Module                                    | Responsibility                                                                         | Uses browser APIs |
| ----------------------------------------- | -------------------------------------------------------------------------------------- | ----------------- |
| `core/schema`                             | Data model, version number, defaults, `Result` and `Change` types                      | no                |
| `core/migrate`                            | Reads any known version (stored data or backup) into the current model, repairing it   | no                |
| `core/ops`                                | Every change as a pure function `State → { state, result }`                            | no                |
| `core/item`                               | Building items in one key order; reading their fields from untrusted input             | no                |
| `core/text`, `core/source`                | Clean-up of titles, notes and tags, duplicate keys; validating the page of an item     | no                |
| `core/query`                              | Search, filters and sorting for the side panel                                         | no                |
| `core/info`, `core/settings`              | Looked-up details and their validation; list kinds; the settings                       | no                |
| `core/csv`, `core/export`                 | CSV writing; export formats                                                            | no                |
| `store/store`                             | Read-change-write through a queue; migration on load; never overwrites unreadable data | via an interface  |
| `store/settings`                          | The same for the settings, under their own key                                         | via an interface  |
| `lookup/providers`                        | Each service's request and how to read its answer                                      | no                |
| `lookup/service`                          | Searching, the answer cache, applying a choice, cover copies, automatic lookups        | via an interface  |
| `messaging/protocol`                      | Request, response and overlay types; validation of incoming requests                   | no                |
| `background/handlers`, `background/menus` | What each request does; menu entries from the lists                                    | no                |
| `background/capture`                      | Context menu clicks and the shortcut: save, show the overlay, or fall back             | via an interface  |
| `overlay/*`                               | The in-page dialog and toast                                                           | DOM, messages     |
| `panel/*`                                 | The side panel (Preact components)                                                     | DOM, messages     |
| `entrypoints/*`                           | Wiring to Chrome: listeners, menus, injection, badges, pages                           | yes               |

Everything without browser APIs is unit-tested directly. The entry points, the overlay and the
side panel are covered by the Playwright tests, which load the built extension into Chromium.

## The library

The toolbar button opens the side panel (`sidePanel.setPanelBehavior`); 1.x and M2 had a
popup. The panel is the one place to browse and change items, written in
[Preact](https://preactjs.com), a few kilobytes, because it is the first page with real interface state:
filters, a selection, an open editor, undo. The options page and the overlay stay plain DOM.

- **Finding:** search over title, notes, tags, the source's host and page title, every word
  required, case and accents ignored (`pokemon` finds `Pokémon`); filters by list, status and
  tag; newest, oldest, title or rating first. All of this is `core/query`.
- **Changing:** an item opens into an editor (title, status, rating, tags, notes, list).
  Text fields save when they lose focus, so a change made elsewhere meanwhile is not
  overwritten while you type. Selected items can be given a status, moved, tagged or deleted
  together.
- **Undo:** `deleteItems`, `updateItems` and `moveItems` answer with the items as they were,
  and `restoreItems` puts such items back: replaced if they still exist, re-inserted by date
  if not, skipped if their list is gone or another item in it now has their title. The panel
  keeps the last 20 changes for Ctrl+Z; deletes, moves and bulk changes also show a notice
  with Undo. Undo lives in the panel's memory, so it ends when the panel closes.
- **Favicons** come from `chrome-extension://<id>/_favicon/?pageUrl=…` (the `favicon`
  permission), which Chrome serves from its own cache. Loading a site's icon from the site
  would tell it that the extension's page lists it.
- **Staying current:** the panel reloads the state on every `storage.onChanged`, so saves from
  the context menu or another window appear at once.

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
{ version: 7, lists: List[], items: Item[] }   // items newest first
List = { id, name, createdAt, kind? }          // createdAt: ms since the epoch
kind: "movie" | "book" | "anime"               // absent: not looked up
Item = { id, listId, title, createdAt, source?, status?, rating?, notes?, tags?, info? }
Source = { url, title? }                       // url: http(s) only
status: "inProgress" | "done"                  // absent: planned
rating: 1 … 5                                  // absent: unrated
notes: string                                  // line breaks kept, ≤ 2000 characters
tags: string[]                                 // lower case, no commas, ≤ 10 of ≤ 30 characters
Info = { provider, id, url, title, year?, creator?, format?, cover? }
```

Other keys in `chrome.storage.local`, none of them part of backups:

| Key                       | Holds                                                                   |
| ------------------------- | ----------------------------------------------------------------------- |
| `settings`                | `{ autoLookup, tmdbKey }`, written through `store/settings`             |
| `lookup:<provider>:<key>` | A service's answer for a title (by `titleKey`), kept for 30 days        |
| `cover:<provider>:<id>`   | A JPEG copy of a cover, 120 px wide, as a `data:` URL; one key per work |

**Invariants** (established by `migrate`, kept by `ops`): ids are unique; every item belongs to
an existing list; no list holds two items with the same title key (`core/text#titleKey`:
cleaned, case-folded, NFKC); at least one list exists; a source URL is http(s) without
credentials, so it is safe to show as a link; optional item fields are left out when they hold
their default, and `core/item#makeItem` writes the fields in one order, so the store's check
whether migration changed anything (comparing JSON) is reliable; an `info` link points at its
provider's own site and its cover at the provider's image host. New list names must differ
from existing ones
ignoring case (data from 1.x may still hold two lists with the same name; nothing merges them).

**Versions.** 3 is what 1.x wrote (key `rw_lists_v3`, plus an always-empty `settings`); 4 is
the same shape without `settings`; 5 adds the optional `source`. Each later change to the shape
gets a new version and a step in `migrate`. 6 adds the optional `status`, `rating`, `notes`
and `tags`; invalid values are dropped one by one, keeping the item. 7 adds the list `kind`
and the item `info`; lists from earlier versions get a kind guessed from their name
(`core/info#guessKind`), while in version 7 a list without one is one the person set to
"something else". On load the store migrates `state` (rewriting it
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

## Looking up details

Each list's `kind` decides the service: Open Library for books, AniList for anime, TMDB for
movies and series. Open Library and AniList need no key; TMDB needs the person's own, kept
in `settings`, outside backups. All three answer cross-origin requests from any origin, so
the worker reaches them with plain `fetch` and the extension still has no host permissions.

- **Only when asked.** Titles leave the device only on "Find details" (one item, showing
  candidates to choose from), on "Find details" for the selected items, or for new items while
  "look up automatically" is on, which it is not by default. A request carries the title and,
  for TMDB, the key; never the notes, tags, source page or other items. Requests send no
  cookies and no referrer.
- **Choosing.** One item: the panel lists up to six candidates and the person picks one or
  none. Bulk and automatic lookups apply a candidate only if its title, or another title the
  service knows (original, romaji, synonyms), equals the item's title as duplicates compare;
  anything less certain is left for the person. A failing service (no key, offline, busy) is
  not asked again for the rest of a bulk lookup; the others carry on.
- **Offline.** Answers are cached for 30 days per service and title. When details are chosen,
  the worker downloads the cover once and keeps a 120 px JPEG (`OffscreenCanvas`) under
  `cover:…`; the panel shows that copy, so it never loads images from the services and covers
  work offline. While choosing, the candidates' covers do load from the services' image hosts.
- **Clean-up.** Once per browser start, cached answers older than 30 days and covers no item
  uses any more are removed.

## Testing

- **Unit tests** (Vitest) cover everything under `core`, `store`, `messaging`, `background`
  and `lookup`, with an in-memory storage area that answers asynchronously like
  `chrome.storage`, and the services' answers as fixtures.
- **End-to-end tests** (Playwright) load the extension into Chromium. They use a build made with
  `wxt build --mode e2e`, which differs from the production build in three ways: host access to
  `http://example.test/` so the overlay can be injected without a real click, an open shadow
  root so tests can reach the overlay, and a `__watchLaterPlusTest` hook in the background that
  runs what a menu click or the shortcut would, since neither can be triggered from outside the
  browser. Lookup tests replace `fetch` inside the service worker, so CI never calls the real
  services, while covers are still decoded and shrunk by Chromium.
- **`scripts/check-manifest.mjs`** runs after every production build and fails it if the
  manifest asks for more than `activeTab`, `contextMenus`, `favicon`, `scripting`, `sidePanel`
  and `storage`, has host permissions or content scripts, or contains any of the e2e build's test aids.

## Conventions

- Pure functions return the same state object when nothing changed; the store skips the write.
- User-facing failures are values (`{ ok: false, error }`), not exceptions, across the
  message boundary. Pages show them inline.
- Text from pages is inserted with `textContent`/`append`, never as HTML.
- Explicit imports; WXT's auto-imports are off.

## Roadmap

Version 2.0 is M0 to M4. Each milestone is one pull request with green CI. Pushing a tag
`vX.Y.Z` that matches `package.json` runs `.github/workflows/release.yml`: the checks and
end-to-end tests, the production build with its manifest check, then a GitHub release with
`watchlater-plus-X.Y.Z-chrome.zip`, `SHA256SUMS.txt` and generated notes.

| Milestone | Scope                                                                                                                                                                                                                                                    | Status          |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| **M0**    | MIT `LICENSE` file                                                                                                                                                                                                                                       | done (#1)       |
| **M1**    | WXT, TypeScript, Vitest, ESLint, Prettier, Playwright and CI. Core logic ported with tests. One serialised writer; versioned data with migration from 1.x. Feature parity with 1.x and its bugs fixed                                                    | done (#2)       |
| **M2**    | Saving: keyboard shortcut next to the context menu; on-demand injection (`activeTab` + `scripting`) instead of the all-sites content script; in-page dialog and toast with Undo in a shadow root; the source page's URL and title saved (data version 5) | done (#3)       |
| **M3**    | Browsing: a side panel in Preact instead of the popup; search and filters; status (planned, in progress, done), rating, notes and tags (data version 6); moving items between lists; bulk actions; undo; favicons next to sources                        | done (#4)       |
| **M4**    | Details: cover, year and creator looked up from Open Library and AniList (no API key needed), optionally TMDB with the user's own key kept in extension storage; results cached; works offline                                                           | done (#5)       |
| M5        | Import from Letterboxd and Goodreads; Markdown export; optional sync through `storage.sync`                                                                                                                                                              | later, optional |
| M6        | Firefox build, store listing and privacy policy (the release workflow came with 2.0)                                                                                                                                                                     | later, optional |
