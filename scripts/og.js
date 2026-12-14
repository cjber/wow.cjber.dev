// Draw site/og.png, the card shown when wow.cjber.dev is shared, with the icon of every addon on the page.
//
//   node scripts/og.js    needs Playwright's Chromium (npx playwright install --only-shell chromium)

import { readFile } from "node:fs/promises";
import { chromium } from "@playwright/test";

const site = new URL("../site/", import.meta.url);
const page = await readFile(new URL("index.html", site), "utf8");
const icons = [...page.matchAll(/<img class="icon" src="([^"]+)"/g)].map(([, src]) => src);

const images = await Promise.all(
  icons.map(async (src) => {
    const svg = await readFile(new URL(src, site), "base64");
    return `<img src="data:image/svg+xml;base64,${svg}" alt="">`;
  }),
);

const card = `<!doctype html><style>
  body { margin: 0; width: 1200px; height: 630px; background: linear-gradient(#2a1d14, #0c0804); font-family: "DejaVu Sans", sans-serif; }
  main { position: absolute; inset: 28px; box-sizing: border-box; border: 1px solid #7a4f14; border-radius: 20px; padding: 76px 66px; }
  p { margin: 0; }
  .label { color: #d9a441; font-size: 20px; font-weight: 700; letter-spacing: 4px; text-transform: uppercase; }
  h1 { margin: 34px 0 22px; color: #f3ead8; font: 700 64px/1.2 "DejaVu Serif", serif; white-space: nowrap; }
  .what { color: #b9ab94; font-size: 26px; line-height: 40px; }
  .icons { display: flex; gap: 18px; margin: 56px 0 52px; }
  .icons img { width: 84px; height: 84px; }
</style><main>
  <p class="label">World of Warcraft: Forever</p>
  <h1>Addons by Cillian Berragan</h1>
  <p class="what">Quests and travel, professions, gathering, macros,<br>Legacy challenges, commissions and a creature field guide.</p>
  <div class="icons">${images.join("")}</div>
  <p class="label">wow.cjber.dev</p>
</main>`;

const browser = await chromium.launch();
try {
  const tab = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await tab.setContent(card, { waitUntil: "load" });
  await tab.screenshot({ path: new URL("og.png", site).pathname });
} finally {
  await browser.close();
}
console.log(`site/og.png: ${icons.length} icons`);
