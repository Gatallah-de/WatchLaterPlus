import {
  test as base,
  chromium,
  type BrowserContext,
  type Page,
  type Worker,
} from "@playwright/test";
import path from "node:path";

/** Built by `wxt build`; `npm run test:e2e` builds first. */
const extensionPath = path.resolve(import.meta.dirname, "../.output/chrome-mv3");

interface Fixtures {
  context: BrowserContext;
  serviceWorker: Worker;
  extensionId: string;
  /** Opens one of the extension's pages, e.g. "options.html". */
  openPage: (file: string) => Promise<Page>;
}

export const test = base.extend<Fixtures>({
  // Playwright requires the destructuring pattern even when no fixtures are used.
  // eslint-disable-next-line no-empty-pattern
  context: async ({}, use) => {
    // A fresh temporary profile per test. Branded Chrome and Edge ignore --load-extension,
    // so this uses Playwright's Chromium, whose new headless mode runs extensions.
    const context = await chromium.launchPersistentContext("", {
      channel: "chromium",
      args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
    });
    await use(context);
    await context.close();
  },
  serviceWorker: async ({ context }, use) => {
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    await use(worker);
  },
  extensionId: async ({ serviceWorker }, use) => {
    await use(new URL(serviceWorker.url()).host);
  },
  openPage: async ({ context, extensionId }, use) => {
    await use(async (file) => {
      const page = await context.newPage();
      await page.goto(`chrome-extension://${extensionId}/${file}`);
      return page;
    });
  },
});

export { expect } from "@playwright/test";
