import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page, baseURL }) => {
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin === baseURL) return route.continue();
    if (url.origin === "https://fonts.googleapis.com") return route.fulfill({ contentType: "text/css", body: "" });
    return route.abort();
  });
});

for (const width of [360, 1280]) {
  test(`jump links lead to addon downloads at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    const addons = page.locator("article.addon");
    await expect(addons.first()).toBeVisible();
    const names = await addons.locator("h2").allTextContents();
    const links = page.locator(".jump a");
    await expect(links).toHaveText([...names, "Made with players"]);
    for (const [i, addon] of (await addons.all()).entries()) {
      await expect(links.nth(i)).toHaveAttribute("href", `#${await addon.getAttribute("id")}`);
      await expect(addon.getByRole("link", { name: "CurseForge", exact: true })).toHaveAttribute("href", /^https:\/\/www\.curseforge\.com\/wow\/addons\//);
    }
    await links.first().click();
    await expect(addons.first()).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test("an unsupported profile link offers a working example", async ({ page }) => {
  await page.goto("/p/#2.abc");
  await expect(page.locator("#error")).toBeVisible();
  await page.locator("#error").getByRole("link", { name: "See an example" }).click();
  await expect(page.locator("#error")).toBeHidden();
  await expect(page.locator("#card")).toBeVisible();
  await expect(page.locator("#name")).toHaveText("Barry Buckfast");
});
