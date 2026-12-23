// Renders assets/icon.svg into the PNGs in public/icon/ with Playwright's Chromium:
// npm run icons (after npx playwright install chromium).
import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";

const root = path.join(import.meta.dirname, "..");
const svg = fs.readFileSync(path.join(root, "assets/icon.svg"));
const src = `data:image/svg+xml;base64,${svg.toString("base64")}`;
const sizes = [16, 32, 48, 128, 512];

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  for (const size of sizes) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(
      `<body style="margin:0"><img src="${src}" width="${size}" height="${size}" style="display:block"></body>`,
    );
    await page.locator("img").evaluate((img) => img.decode());
    const file = path.join(root, `public/icon/${size}.png`);
    await page.screenshot({ path: file, omitBackground: true });
    console.log(`wrote ${path.relative(root, file)}`);
  }
} finally {
  await browser.close();
}
