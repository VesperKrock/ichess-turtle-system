import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { servePreview } from "./serve.mjs";
import { POLYGONS } from "../geometry.mjs";

const modulePath = process.env.PLAYWRIGHT_MODULE;
const { chromium } = await import(modulePath ? pathToFileURL(modulePath).href : "playwright");
const output = process.env.THREE_PLAYER_EVIDENCE ?? join(tmpdir(), "ichess-3pc-r01", "after");
await mkdir(output, { recursive: true });
const { server, origin } = await servePreview();
const browser = await chromium.launch({ channel: "chrome" });
const issues = [];
const layouts = [];

try {
  for (const [width, height] of [[1440, 900], [1366, 768], [390, 844], [320, 568]]) {
    const mobile = width < 500;
    const page = await browser.newPage({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile });
    page.on("pageerror", error => issues.push(error.message));
    await page.goto(origin);
    await page.locator("#board .square").first().waitFor();
    assert.equal(await page.locator("#appTitle").textContent(), "Cờ Vua Truyền Cảm Hứng");
    assert.equal(await page.locator("#appVariantBadge").textContent(), "Cờ Tiêu Chuẩn");
    await page.screenshot({ path: join(output, "standard-" + width + ".png") });
    const standard = await page.locator("#board").boundingBox();
    await page.goto(origin + "/?3pc=1");
    await page.locator(".three-player-cell").first().waitFor();
    assert.equal(await page.locator("#appTitle").textContent(), "Cờ Vua Truyền Cảm Hứng");
    assert.equal(await page.locator("#appVariantBadge").textContent(), "Cờ Vua 3 Người");
    assert.equal(await page.locator(".three-player-cell").count(), 96);
    assert.equal(await page.locator(".three-player-artwork image").count(), 48);
    await page.locator("#threePlayerTheme").selectOption("iChessRed");
    const viewport = page.locator(".three-player-viewport");
    const layout = await viewport.evaluate(frame => {
      const svg = frame.querySelector("svg");
      const coordinates = svg.querySelector(".three-player-coordinates").getBBox();
      const artwork = svg.querySelector(".three-player-artwork").getBBox();
      const vb = svg.viewBox.baseVal;
      const within = box => box.x >= vb.x && box.y >= vb.y &&
        box.x + box.width <= vb.x + vb.width && box.y + box.height <= vb.y + vb.height;
      const board = frame.getBoundingClientRect();
      return { width: frame.clientWidth, height: frame.clientHeight, scrollWidth: frame.scrollWidth,
        scrollHeight: frame.scrollHeight, cssOverflow: getComputedStyle(frame).overflow,
        within: within(coordinates) && within(artwork), pageWidth: document.documentElement.scrollWidth,
        top: board.top, bottom: board.bottom };
    });
    assert.ok(layout.width >= (mobile ? width * .84 : 600), JSON.stringify(layout));
    assert.equal(layout.scrollWidth, layout.width);
    assert.equal(layout.scrollHeight, layout.height);
    assert.equal(layout.cssOverflow, "clip");
    assert.ok(layout.within);
    assert.ok(layout.pageWidth <= width);
    assert.ok(Math.abs(layout.width / layout.height - 890 / 820) < 0.005);
    assert.ok(layout.top >= 0 && layout.bottom <= height);
    await page.screenshot({ path: join(output, "3pc-" + width + ".png"), fullPage: true });
    layouts.push({ width, height, standard, ...layout });

    if (width === 390) {
      const coordinates = await page.locator('[data-cell="W-e2"]').evaluate((cell, [x, y]) => {
        const point = new DOMPoint(x, y).matrixTransform(cell.getScreenCTM());
        return [point.x, point.y];
      }, POLYGONS["W-e2"].center);
      await page.touchscreen.tap(...coordinates);
      assert.equal(await page.locator(".three-player-marks circle:not(.is-capture)").count(), 2);
      const checkbox = page.locator("#threePlayerTargets");
      await checkbox.uncheck();
      assert.equal(await page.locator(".three-player-marks circle").count(), 0);
      await checkbox.check();
      assert.equal(await page.locator(".three-player-marks circle").count(), 2);
      await page.locator("#threePlayerScene").selectOption("pawn");
      assert.equal(await page.locator(".three-player-marks circle.is-capture").count(), 3);
      await page.locator("#threePlayerLanguage").click();
      assert.equal(await page.locator("#appTitle").textContent(), "Inspirational Chess");
      assert.equal(await page.locator("#appVariantBadge").textContent(), "Three-Player Chess");
      await page.locator("#threePlayerZoom").fill("200");
      await viewport.scrollIntoViewIfNeeded();
      const before = await viewport.locator("svg").evaluate(svg => svg.style.transform);
      const box = await viewport.boundingBox();
      // Start on the SVG gutter, which is empty at the fitted position.
      const offset = box.width * .5;
      await page.mouse.move(box.x + offset, box.y + box.height * .15);
      await page.mouse.down();
      await page.mouse.move(box.x + offset + 27, box.y + box.height * .15 + 23, { steps: 4 });
      await page.mouse.up();
      const after = await viewport.locator("svg").evaluate(svg => svg.style.transform);
      assert.notEqual(after, before);
      assert.equal(await viewport.evaluate(frame => frame.scrollTop + frame.scrollLeft), 0);
      await page.locator("#threePlayerZoom").fill("100");
      assert.equal(await viewport.locator("svg").evaluate(svg => svg.style.transform), "translate(0px, 0px) scale(1)");
    }
    await page.close();
  }
  assert.deepEqual(issues, []);
  await writeFile(join(output, "ux-layout.json"), JSON.stringify(layouts, null, 2) + "\n");
  console.log(JSON.stringify({ result: "PASS", layouts }));
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
