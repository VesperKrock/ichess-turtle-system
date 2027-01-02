import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { POLYGONS } from "../geometry.mjs";
import { initialPosition } from "../engine.mjs";
import { servePreview } from "./serve.mjs";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : "playwright");
const before = process.argv.includes("--before");
const output = join(process.env.THREE_PLAYER_EVIDENCE ?? join(tmpdir(), "ichess-3pc-r21"), before ? "before" : "after");
const themes = ["iChessRed", "classic", "ocean", "forest", "rose", "darkWood"];
const { server, origin } = await servePreview();
const browser = await chromium.launch({ channel: "chrome" });
const rows = [];
const cell = (page, id) => page.locator('[data-cell="' + id + '"]');
const point = (page, id) => cell(page, id).evaluate((node, [x, y]) => {
  const p = new DOMPoint(x, y).matrixTransform(node.getScreenCTM());
  return [p.x, p.y];
}, POLYGONS[id].center);
const appearance = node => {
  const css = getComputedStyle(node);
  return { focus: document.activeElement === node, keyboard: node.matches(":focus-visible"),
    outline: css.outlineStyle, fill: css.fill, stroke: css.stroke };
};

try {
  await mkdir(output, { recursive: true });
  if (before) {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    // Local chess interaction on the public build. No room or network action.
    await page.goto("https://vesperkrock.github.io/ichess-turtle-system/");
    const square = page.locator('[data-square="e2"]').first();
    await square.click();
    await page.screenshot({ path: join(output, "production-standard.png") });
    rows.push({ production: "standard", selected: await square.getAttribute("class"),
      marks: await page.locator("#board .legal-move").count() });
    await page.close();
  }
  for (const [width, height] of [[1366, 768], [390, 844]]) {
    const mobile = width < 500;
    const page = await browser.newPage({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(origin + "/?3pc=1");
    const tap = async id => (mobile ? page.touchscreen.tap(...await point(page, id)) : page.mouse.click(...await point(page, id)));
    for (const theme of themes) {
      await page.locator("#threePlayerTheme").selectOption(theme);
      await cell(page, "W-e2").scrollIntoViewIfNeeded();
      const normal = await cell(page, "W-e2").evaluate(appearance);
      await tap("W-e2");
      const selected = await cell(page, "W-e2").evaluate(appearance);
      rows.push({ width, theme, normal, selected });
      assert.equal(await cell(page, "W-e2").getAttribute("aria-pressed"), "true");
      await page.screenshot({ path: join(output, theme + "-" + width + ".png") });
      if (!before) {
        assert.equal(selected.outline, "none");
        assert.notEqual(selected.fill, normal.fill);
        assert.equal(await page.locator(".three-player-marks circle:not(.is-capture)").count(), 2);
      }
      await tap("W-e2");
      assert.equal(await page.locator('.three-player-cell[aria-pressed="true"]').count(), 0);
      if (!before) {
        const pieces = Object.entries(initialPosition().pieces);
        for (const side of ["white", "red", "black"]) {
          for (const kind of ["r", "n", "b", "q", "k", "p"]) {
            const [id] = pieces.find(([, piece]) => piece.seat === side && piece.type === kind);
            await tap(id);
            assert.equal(await cell(page, id).getAttribute("aria-pressed"), "true", [theme, width, id]);
            assert.equal((await cell(page, id).evaluate(appearance)).outline, "none");
            await tap(id);
          }
        }
      }
    }
    if (!before && !mobile) {
      const target = cell(page, "W-e2");
      await page.locator("#threePlayerTheme").focus();
      await page.keyboard.press("Tab");
      await target.focus();
      await target.press("ArrowUp");
      await page.keyboard.press("ArrowDown");
      assert.equal((await target.evaluate(appearance)).keyboard, true);
      assert.notEqual((await target.evaluate(appearance)).stroke, "none");
      await target.press("Enter");
      await page.screenshot({ path: join(output, "keyboard-" + width + ".png") });
      await target.press("Escape");
      assert.equal(await page.locator('.three-player-cell[aria-pressed="true"]').count(), 0);
      const start = await point(page, "W-e2");
      const end = await point(page, "W-e4");
      await page.mouse.move(...start);
      await page.mouse.down();
      await page.mouse.move(...end, { steps: 6 });
      await page.mouse.up();
      assert.equal(await page.locator(".three-player-cell.is-last").count(), 2);
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
  await writeFile(join(output, "selection.json"), JSON.stringify(rows, null, 2));
  console.log(JSON.stringify(rows));
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
