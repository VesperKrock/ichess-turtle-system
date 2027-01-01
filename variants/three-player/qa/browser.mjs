import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { servePreview } from "./serve.mjs";
import { POLYGONS } from "../geometry.mjs";

const dependency = process.env.PLAYWRIGHT_MODULE;
const { chromium } = await import(dependency ? pathToFileURL(dependency).href : "playwright");
const root = fileURLToPath(new URL("../../../", import.meta.url));
const baselineFiles = new Map(["index.html", "script.js", "style.css"].map(file =>
  [file, execFileSync("git", ["show", "local/three-player-r0-approved:" + file], { cwd: root })]));
baselineFiles.set("index.html", Buffer.from(baselineFiles.get("index.html").toString("utf8")
  .replace(/<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@2" defer><\/script>/, "")));
const screenshots = process.env.THREE_PLAYER_EVIDENCE ?? path.join(tmpdir(), "ichess-3pc-r0-qa");
await mkdir(screenshots, { recursive: true });
const { server, origin } = await servePreview();
let browser;
const errors = [];

async function pageFor(options = {}, useBaseline = false) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  if (useBaseline) {
    await page.route(origin + "/**", route => {
      const file = new URL(route.request().url()).pathname.slice(1) || "index.html";
      const body = baselineFiles.get(file);
      const types = { "index.html": "text/html", "script.js": "text/javascript", "style.css": "text/css" };
      return body ? route.fulfill({ contentType: types[file] + "; charset=utf-8", body }) : route.continue();
    });
  }
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("request", request => {
    if (!request.url().startsWith(origin + "/") && !request.url().startsWith("data:")) {
      errors.push("External request: " + request.url());
    }
  });
  page.on("response", response => {
    if (response.status() >= 400) errors.push(response.status() + " " + response.url());
  });
  return page;
}

const square = (page, id) => page.locator(`[data-cell="${id}"]`);
const standard = (page, id) => page.locator(`#board [data-square="${id}"]`);

async function center(page, id) {
  await square(page, id).scrollIntoViewIfNeeded();
  return square(page, id).evaluate((cell, [x, y]) => {
    const screen = new DOMPoint(x, y).matrixTransform(cell.getScreenCTM());
    return [screen.x, screen.y];
  }, POLYGONS[id].center);
}

async function chooseVariant(page, variant) {
  await page.locator("#chessTypeSelect").selectOption("variants");
  await page.locator("#variantSelect").selectOption(variant);
  await page.locator("#applySettingsButton").click();
}

async function snapshot(page) {
  return page.locator("#board").evaluate(board => {
    const rect = element => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return { x, y, width, height };
    };
    return { board: rect(board), game: rect(document.querySelector(".game-layout")),
      cells: [...board.children].map(tile => [tile.dataset.square, tile.className, tile.querySelector("img")?.src]) };
  });
}

async function options(page, value) {
  await page.locator("#threePlayerScene").selectOption(value);
  return page.locator(".three-player-cell.is-target").evaluateAll(nodes => nodes.map(node => node.dataset.cell));
}

try {
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const viewport = { width: 1440, height: 1000 };
  const desktop = await pageFor({ viewport });
  await desktop.goto(origin);
  await standard(desktop, "e2").waitFor();
  const desktopStandard = await snapshot(desktop);
  const oldDesktop = await pageFor({ viewport }, true);
  await oldDesktop.goto(origin);
  await standard(oldDesktop, "e2").waitFor();
  assert.deepEqual(desktopStandard, await snapshot(oldDesktop));
  await oldDesktop.context().close();

  await standard(desktop, "e2").click();
  await standard(desktop, "e4").click();
  await standard(desktop, "e4").locator('img[src*="white-pawn"]').waitFor();
  await chooseVariant(desktop, "three-player");
  await desktop.waitForURL("**/?3pc=1&play=1");
  await desktop.locator(".three-player-switch").click();
  await desktop.waitForURL("**/?3pc=1");
  await square(desktop, "W-e2").waitFor();
  assert.equal(await desktop.locator(".three-player-cell").count(), 96);
  assert.equal(await desktop.locator(".three-player-artwork image").count(), 48);
  assert.equal(await desktop.locator(".three-player-seat-marker").count(), 16);
  assert.equal(await desktop.locator(".three-player-artwork image").evaluateAll(nodes =>
    new Set(nodes.map(node => node.getAttribute("href"))).size), 12);
  assert.ok(await desktop.locator(".three-player-panel").evaluate(panel =>
    panel.getBoundingClientRect().left > document.querySelector(".three-player-viewport").getBoundingClientRect().right));

  const palettes = {
    iChessRed: ["#f8e8d0", "#a83246"], classic: ["#eed7ad", "#b88761"],
    ocean: ["#cfe2f3", "#456fd0"], forest: ["#d8f0ab", "#527d27"],
    rose: ["#efd1dc", "#a84a65"], darkWood: ["#d5b07a", "#6b452a"]
  };
  for (const [theme, expected] of Object.entries(palettes)) {
    await desktop.locator("#threePlayerTheme").selectOption(theme);
    const colors = await desktop.evaluate(() => ["--board-light", "--board-dark"].map(variable =>
      document.body.style.getPropertyValue(variable).toLowerCase()));
    assert.deepEqual(colors, expected);
    await desktop.screenshot({ path: path.join(screenshots, "theme-" + theme + ".png") });
  }
  await desktop.locator("#threePlayerTheme").selectOption("iChessRed");
  const cdp = await desktop.context().newCDPSession(desktop);
  await cdp.send("Emulation.setEmulatedVisionDeficiency", { type: "achromatopsia" });
  await desktop.screenshot({ path: path.join(screenshots, "wine-grayscale.png") });
  await cdp.send("Emulation.setEmulatedVisionDeficiency", { type: "none" });

  await desktop.mouse.click(...await center(desktop, "W-e2"));
  assert.equal(await desktop.locator(".three-player-cell.is-target").count(), 2);
  await desktop.mouse.move(...await center(desktop, "W-e2"));
  await desktop.mouse.down();
  const [toX, toY] = await center(desktop, "W-e4");
  await desktop.mouse.move(toX, toY, { steps: 8 });
  await desktop.mouse.up();
  assert.equal(await desktop.locator(".three-player-cell.is-last").count(), 2);
  assert.equal(await square(desktop, "W-e4").evaluate(node => node.classList.contains("has-piece")), true);

  const bishop = await options(desktop, "bishop");
  assert.ok(bishop.includes("R-a1") && bishop.includes("B-a1"));
  const rook = await options(desktop, "rook");
  assert.ok(rook.includes("B-e1") && !rook.includes("R-d4"));
  const knight = await options(desktop, "knight");
  assert.equal(knight.length, 10);
  const pawns = await options(desktop, "pawn");
  assert.deepEqual([...pawns].sort(), ["B-e4", "R-c4", "R-d4", "R-e4"]);
  await options(desktop, "check");
  assert.equal(await desktop.locator(".three-player-checks circle").count(), 1);
  assert.match(await square(desktop, "W-d4").getAttribute("aria-label"), /chiếu/);
  await desktop.locator("#threePlayerDebug").check();
  assert.equal(await desktop.locator(".three-player-debug text:visible").count(), 96);
  await desktop.screenshot({ path: path.join(screenshots, "center-check-debug.png") });
  await desktop.locator(".three-player-exit").click();
  await standard(desktop, "e4").locator('img[src*="white-pawn"]').waitFor();
  assert.equal(await desktop.locator(".three-player-stage").count(), 0);
  await desktop.context().close();
  console.log("PASS desktop setup, six themes, movement scenarios, drag, check, debug, restore, Standard parity");

  const mobileOptions = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
  const mobile = await pageFor(mobileOptions);
  const oldMobile = await pageFor(mobileOptions, true);
  await Promise.all([mobile.goto(origin), oldMobile.goto(origin)]);
  await Promise.all([standard(mobile, "e2").waitFor(), standard(oldMobile, "e2").waitFor()]);
  assert.deepEqual(await snapshot(mobile), await snapshot(oldMobile));
  await oldMobile.context().close();
  await mobile.goto(origin + "/?3pc=1");
  await square(mobile, "W-a2").waitFor();
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth), 390);
  const [x, y] = await center(mobile, "W-e2");
  await mobile.touchscreen.tap(x, y);
  assert.equal(await mobile.locator(".three-player-cell.is-target").count(), 2);
  const [destX, destY] = await center(mobile, "W-e4");
  const touch = await mobile.context().newCDPSession(mobile);
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: destX, y: destY }] });
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  assert.equal(await mobile.locator(".three-player-cell.is-last").count(), 2);
  await options(mobile, "knight");
  await mobile.locator("#threePlayerDebug").check();
  await mobile.screenshot({ path: path.join(screenshots, "mobile-knight-debug.png"), fullPage: true });
  await mobile.locator("#threePlayerZoom").fill("150");
  assert.equal(await mobile.locator("output[for=threePlayerZoom]").textContent(), "150%");
  assert.ok(await mobile.locator(".three-player-viewport").evaluate(el =>
    getComputedStyle(el).overflow === "clip" && Math.abs(el.querySelector("svg").getBoundingClientRect().width - el.clientWidth * 1.5) < 2));
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth), 390);
  await mobile.context().close();
  console.log("PASS mobile tap, touch drag, zoom, debug, Standard parity");

  for (const variant of ["twin-kings", "three-check", "king-of-the-hill", "chess960", "duck-chess", "atomic", "four-player"]) {
    const page = await pageFor({ viewport });
    await page.goto(origin + (variant === "four-player" ? "/?4pc=1" : "/"));
    await standard(page, "e2").waitFor();
    await chooseVariant(page, variant);
    if (variant === "twin-kings") {
      await page.locator("#twinKingsBoard [data-square]").first().waitFor();
    } else if (variant === "four-player") {
      await page.locator("#fourPlayerMount [data-square]").first().waitFor();
    } else {
      const titles = {
        "three-check": "Cờ Ba Lần Chiếu", "king-of-the-hill": "Cờ Vua Lên Đồi",
        "chess960": "Chess960", "duck-chess": "Cờ Vịt", "atomic": "Cờ Nổ"
      };
      await page.locator("#appVariantBadge").filter({ hasText: titles[variant] }).waitFor();
      assert.equal(await page.locator("#board [data-square]").count(), 64);
    }
    assert.equal(await page.locator(".three-player-stage").count(), 0);
    await page.context().close();
    console.log("PASS released variant " + variant);
  }

  assert.deepEqual(errors, []);
  console.log("PASS no page errors, console errors, external requests, or missing assets");
  console.log("Evidence " + screenshots);
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
