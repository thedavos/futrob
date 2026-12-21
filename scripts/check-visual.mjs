// Exercise isolated product stories. Screenshots are review artifacts, never golden pixels.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { chromium } from "playwright";

const root = resolve("storybook-static");
const output = resolve("test-results/visual");
const { entries } = JSON.parse(await readFile(join(root, "index.json"), "utf8"));
const scenarios = {
  "player-statistics-overview": ["playground", "english", "loading", "empty", "error-state"],
  "competition-overview": ["playground"],
  "competition-fixture": ["agenda", "filtered-empty"],
  "competition-player-rankings": ["names-partially-loading"],
  "competition-captain-roster": ["full-roster"],
  "admin-provider-health": ["playground"],
  "admin-plans-and-requests": ["queue", "queue-english", "denied"],
};
const viewports = [
  [1920, 1080],
  [1440, 900],
  [1024, 768],
  [768, 1024],
  [640, 450],
  [390, 844],
  [320, 568],
];
const issues = [];
const report = [];
await mkdir(output, { recursive: true });

function inspectLayout() {
  const problems = [];
  const page = document.documentElement;
  const bounds = (element) => element.getBoundingClientRect();
  const visible = (element) =>
    element.checkVisibility({ visibilityProperty: true }) && bounds(element).width > 0;
  if (page.scrollWidth > page.clientWidth) problems.push("page scrolls horizontally");
  for (const region of document.querySelectorAll("main, header, [role=dialog]")) {
    if (
      visible(region) &&
      region.scrollWidth > region.clientWidth + 1 &&
      !["scroll", "auto"].includes(getComputedStyle(region).overflowX)
    ) {
      problems.push(region.tagName + " content overflows");
    }
  }
  const headings = [...document.querySelectorAll("h1")].filter(visible);
  for (const heading of headings) {
    const rect = bounds(heading);
    if (rect.left < -1 || rect.right > page.clientWidth + 1)
      problems.push("title outside viewport");
    const header = heading.closest("header");
    if (!header) continue;
    for (const action of header.querySelectorAll("a,button,input")) {
      if (!visible(action) || heading.contains(action) || action.contains(heading)) continue;
      const other = bounds(action);
      if (
        Math.min(rect.right, other.right) - Math.max(rect.left, other.left) > 1 &&
        Math.min(rect.bottom, other.bottom) - Math.max(rect.top, other.top) > 1
      )
        problems.push("title overlaps action");
    }
  }
  if (!document.querySelector("#storybook-root")?.innerText.trim()) problems.push("empty story");
  return problems;
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    reducedMotion: "reduce",
    locale: "es-PE",
    timezoneId: "America/Lima",
  });
  // Serve only the built Storybook to this browser, without starting a server or calling the API.
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    const file = resolve(root, "." + decodeURIComponent(url.pathname));
    if (url.origin !== "http://futrob.test" || !file.startsWith(root + sep)) return route.abort();
    try {
      await route.fulfill({ path: file });
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      await route.fulfill({ status: 404 });
    }
  });
  for (const [group, variants] of Object.entries(scenarios)) {
    for (const variant of variants) {
      const id = "product-" + group + "--" + variant;
      if (!entries[id]) throw new Error("Missing story " + id);
      await page.goto("http://futrob.test/iframe.html?viewMode=story&embed=true&id=" + id);
      await page.waitForFunction(
        () =>
          document.querySelector("#storybook-root")?.innerText.trim() ||
          document.querySelector(".sb-show-errordisplay"),
      );
      if (await page.locator(".sb-show-errordisplay").count())
        throw new Error("Story failed " + id);
      await page.evaluate(() => document.fonts.ready);
      for (const [width, height] of viewports) {
        const key = id + "-" + width;
        await page.setViewportSize({ width, height });
        await page.evaluate(
          () =>
            new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
        );
        const errors = await page.evaluate(inspectLayout);
        await page.screenshot({
          path: join(output, key + ".png"),
          animations: "disabled",
          fullPage: true,
        });
        for (const message of errors) issues.push(key + " " + message);
        report.push({ id, width, height, errors });
      }
    }
  }
} finally {
  await browser.close();
  await writeFile(join(output, "report.json"), JSON.stringify(report, null, 2));
  const cards = report.map(({ id, width, errors }) => {
    const file = id + "-" + width + ".png";
    return `<figure><figcaption>${id.slice(8)} · ${width} px</figcaption><strong>${errors.join(" · ")}</strong><a href="${file}"><img loading="lazy" src="${file}" alt="${id} at ${width}px"></a></figure>`;
  });
  await writeFile(
    join(output, "index.html"),
    `<!doctype html><html lang="en"><meta charset="utf-8"><title>Futrob · Visual review</title>
  <style>body{font:14px system-ui;background:#101214;color:#f8f9fa}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,310px),1fr));gap:16px}figure{margin:0}strong{color:#ffc107}img{width:100%;display:block;margin-top:8px}a{display:block;max-height:550px;overflow:auto}</style>
  <h1>Futrob · ${report.length} views · ${issues.length} issues</h1><main>${cards.join("")}</main></html>`,
  );
}
process.stdout.write(`${report.length} views, ${issues.length} layout issues\n`);
if (issues.length) {
  console.error(issues.join("\n"));
  process.exitCode = 1;
}
