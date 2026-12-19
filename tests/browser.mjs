import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
});
try {
  for (const width of [390, 820, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const errors = [];
    page.on("pageerror", (err) => errors.push(err.message));
    for (const path of [
      "/",
      "/games",
      "/games/ricochet",
      "/leaderboards",
      "/support",
      "/news",
      "/about",
      "/login",
      "/register",
      "/privacy",
      "/terms",
    ]) {
      await page.goto((process.env.ORIGIN || "http://127.0.0.1:5173") + path, {
        waitUntil: "networkidle",
      });
      assert.ok(await page.locator("main").innerText(), path);
      if (
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        )
      )
        errors.push("overflow " + path);
      if (path === "/" || path === "/leaderboards")
        await page.screenshot({
          path: "screens/" + width + (path === "/" ? "home" : "rank") + ".png",
        });
      if (path === "/") {
        await page.getByText("View Gallery").click();
        await page.getByText("Next concept").click();
        await page.getByLabel("Close").click();
      }
    }
    console.log(width, errors);
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally {
  await browser.close();
}
