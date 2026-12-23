# WatchLater+

A Chrome extension for saving titles you come across on the web (movies, books, anime, anything)
into lists. Highlight a title, right-click, choose a list. Everything stays on your device.

> **Status:** being rebuilt as version 2. Milestone M1 (TypeScript foundation) is in place;
> see [docs/architecture.md](docs/architecture.md) for the design and the roadmap.

## Features

- **Right-click to save:** _Add to WatchLater+ → Movies_ saves the selected text. _New list…_
  creates a list and saves the selection to it.
- **Clean titles:** whitespace, invisible characters and wrapping quotes are removed
  (`„Dune“` → `Dune`), while titles like `(500) Days of Summer` are left alone. A title a list
  already holds is not added twice, whatever its case or spacing.
- **Popup:** everything you saved, newest first, with single and bulk delete.
- **Settings page:** your lists with their items, new lists, deleting lists, CSV export per list
  or for all lists, and JSON backup and restore. Backups from version 1.x can be restored.
- **Private:** data is kept in `chrome.storage.local`. The extension makes no network requests.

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

| Command                         | What it does                                                     |
| ------------------------------- | ---------------------------------------------------------------- |
| `npm run dev`                   | WXT dev mode: rebuilds and reloads the extension on every change |
| `npm run build` / `npm run zip` | Builds `.output/chrome-mv3` / a zip of it                        |
| `npm test`                      | Unit tests (Vitest)                                              |
| `npm run test:e2e`              | Builds, then runs the end-to-end tests in Chromium (Playwright)  |
| `npm run check`                 | Formatting, lint, type check and unit tests, as CI runs them     |
| `npm run format`                | Formats everything with Prettier                                 |

The end-to-end tests need Playwright's Chromium once: `npx playwright install chromium`.
Branded Chrome and Edge no longer load unpacked extensions from the command line, so the tests
cannot use them.

## Project layout

```
src/
  core/         pure logic: data model, migrations, changes, text clean-up, CSV/JSON export
  store/        the only code that reads and writes storage
  background/   request handling and the context menu (pure, unit-tested)
  messaging/    typed requests between pages and the background worker
  entrypoints/  WXT entry points: background worker, content script, popup, options
  ui/           DOM helpers and the stylesheet
tests/          unit tests, mirroring src/
e2e/            Playwright tests against the built extension
```

## License

[MIT](LICENSE) © 2025 George Atallah
