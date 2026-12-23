// Guards the production build's promises: no access to any site until the person acts, and
// none of the e2e build's test aids. Usage: node scripts/check-manifest.mjs .output/chrome-mv3
import fs from "node:fs";
import path from "node:path";

const dir = process.argv[2] ?? ".output/chrome-mv3";
const manifest = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8"));
const background = fs.readFileSync(path.join(dir, "background.js"), "utf8");
const overlay = fs.readFileSync(path.join(dir, "overlay.js"), "utf8");

const problems = [];
const expected = ["activeTab", "contextMenus", "favicon", "scripting", "sidePanel", "storage"];
const actual = [...(manifest.permissions ?? [])].sort();
if (JSON.stringify(actual) !== JSON.stringify(expected)) {
  problems.push(`permissions are ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);
}
for (const key of ["host_permissions", "optional_host_permissions", "content_scripts"]) {
  if (manifest[key]?.length)
    problems.push(`${key} must be empty: ${JSON.stringify(manifest[key])}`);
}
if (background.includes("__watchLaterPlusTest"))
  problems.push("background.js contains the e2e hook");
if (!overlay.includes("closed")) problems.push("overlay.js does not use a closed shadow root");

if (problems.length) {
  console.error(`Manifest check failed for ${dir}:\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
console.log(`Manifest check passed for ${dir}: ${actual.join(", ")}; no site access.`);
