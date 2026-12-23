# WatchLater+

A Chrome extension for saving titles you come across on the web (movies, books, anime, anything)
into lists. Highlight a title, right-click or press a shortcut, choose a list. Everything stays
on your device.

> **Status:** version 2.0 is out: milestones M1 (foundation), M2 (saving), M3 (browsing) and
> M4 (details). See [docs/architecture.md](docs/architecture.md) for the design and the
> roadmap.

## Features

- **Right-click to save:** _Add to WatchLater+ → Movies_ saves the selected text and confirms in
  the page, with Undo. _New list…_ asks for a name in the page and saves the selection to it.
- **Keyboard shortcut:** <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd> (changeable at
  `chrome://extensions/shortcuts`) opens a small dialog for the selection: edit the title,
  choose a list or create one.
- **Where it came from:** each item keeps the page it was saved from, shown as a link.
- **Clean titles:** whitespace, invisible characters and wrapping quotes are removed
  (`„Dune“` → `Dune`), while titles like `(500) Days of Summer` are left alone. A title a list
  already holds is not added twice, whatever its case or spacing.
- **Side panel library:** the toolbar button opens everything you saved beside the page.
  Search titles, notes, tags and sites; filter by list, status or tag; sort by date, title or
  rating. Mark items planned, in progress or done, rate them, tag them, add notes, rename them
  or move them to another list, one at a time or many at once. <kbd>Ctrl</kbd>+<kbd>Z</kbd>
  undoes the last changes, deletes included.
- **Details:** find the cover, year and author or studio of an item in Open Library (books),
  AniList (anime) or TMDB (movies and series, with your own free key), and choose the right
  match. Optionally, new items are looked up as you save them. Covers are kept on your device,
  so your lists work offline.
- **Settings page:** your lists with their items and what each holds, new lists, deleting
  lists, CSV export per list or for all lists, and JSON backup and restore. Backups from
  version 1.x can be restored.
- **Private:** data is kept in `chrome.storage.local`. The only network requests are lookups,
  and they happen only when you ask (or after you turn on automatic lookups): they send the
  item's title, and for TMDB your key, to the service for its list, and nothing else. Sites'
  icons come from the browser's own cache. The extension has no access to any site: it sees a
  page only at the moment you save from it (`activeTab`), so installing it shows no warning
  about your data on websites.

## Install

Download `watchlater-plus-<version>-chrome.zip` from the
[latest release](https://github.com/Gatallah-de/WatchLaterPlus/releases/latest) and unzip it.
Open `chrome://extensions` (or `edge://extensions`), turn on **Developer mode**, click **Load
unpacked** and choose the unzipped folder. `SHA256SUMS.txt` in the release lets you check the
download.

## Install from source

Requires Node.js 22.13 or later.

```bash
git clone https://github.com/Gatallah-de/WatchLaterPlus.git
cd WatchLaterPlus
npm install
npm run build
```

Then open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and choose
`.output/chrome-mv3`.

Each CI run also uploads the built extension as `watchlater-plus-chrome` on its summary page:
unzip it and load that folder.

**Coming from 1.x?** The rebuilt extension is a separate unpacked extension, so it does not see
the old one's data. Export a JSON backup from the old settings page and restore it in the new
one.

## Development

| Command            | What it does                                                                      |
| ------------------ | --------------------------------------------------------------------------------- |
| `npm run dev`      | WXT dev mode: rebuilds and reloads the extension on every change                  |
| `npm run build`    | Builds `.output/chrome-mv3` and checks its permissions                            |
| `npm run zip`      | A zip of the build (releases are built by `.github/workflows/release.yml`)        |
| `npm run icons`    | Renders `assets/icon.svg` into the PNGs in `public/icon/` (Playwright's Chromium) |
| `npm test`         | Unit tests (Vitest)                                                               |
| `npm run test:e2e` | Builds the test variant, then runs the end-to-end tests in Chromium (Playwright)  |
| `npm run check`    | Formatting, lint, type check and unit tests, as CI runs them                      |
| `npm run format`   | Formats everything with Prettier                                                  |

The end-to-end tests need Playwright's Chromium once: `npx playwright install chromium`.
Branded Chrome and Edge no longer load unpacked extensions from the command line, so the tests
cannot use them. The tests run against a test variant of the build, described in
[docs/architecture.md](docs/architecture.md#testing).

## Project layout

```
src/
  core/         pure logic: data model, migrations, changes, search, text clean-up, exports
  store/        the only code that reads and writes storage
  background/   request handling and the context menu (pure, unit-tested)
  messaging/    typed requests between pages and the background worker
  entrypoints/  WXT entry points: background worker, overlay script, side panel, options
  overlay/      the dialog and toast injected into the page you save from
  panel/        the side panel (Preact)
  lookup/       Open Library, AniList and TMDB: requests, answers, cache and covers
  ui/           DOM helpers and the stylesheet
tests/          unit tests, mirroring src/
e2e/            Playwright tests against the built extension
scripts/        build checks
```

## License

[MIT](LICENSE) © 2025 George Atallah
