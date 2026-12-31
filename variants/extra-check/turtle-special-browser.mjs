import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { serveGameplay } from "../four-player/qa/serve-gameplay.mjs";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : "playwright");
const production = process.env.ICHESS_TURTLE_LIVE_QA === "1";
const local = production ? null : await serveGameplay();
const app = (production ? "https://vesperkrock.github.io" : local.origin) + "/ichess-turtle-system/";
const browser = await chromium.launch({ channel: "chrome" });
const evidence = resolve(process.env.ICHESS_CAPTURE_QA ?? "variants/_handoff/turtle-duck-evidence");
await mkdir(evidence, { recursive: true });
const errors = [];
const key = "ichessMainGame.v1";
const square = (page, name) => page.locator('#board [data-square="' + name + '"]');
const boardFen = page => page.evaluate(() => Turtle1BotContext.game.fen());
const snap = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
const ply = (page, count) => page.waitForFunction(n => document.querySelectorAll("#moveHistory [data-ply]").length === n, count);
const screen = (page, name) => page.screenshot({ path: resolve(evidence, name + ".png") });
const piece = (page, at, name) => square(page, at).locator('img[src*="' + name + '."]').waitFor();

async function open(fen, mode, playerColor = "w", prior = {}, manual = false) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ["clipboard-read", "clipboard-write"] });
  const page = await context.newPage();
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(app);
  await square(page, "e2").waitFor();
  await page.evaluate(({ key, fen, mode, playerColor, prior }) => {
    localStorage.setItem(key, JSON.stringify({ version: 1, fen, mode, playerColor, language: "en",
      soundEnabled: false, turtleStateVersion: 1, ...prior }));
  }, { key, fen, mode, playerColor, prior });
  await page.reload();
  await square(page, "e2").waitFor();
  await page.waitForFunction(mode => document.querySelector("#modeSelect").value === mode, mode);
  if (manual) await page.evaluate(() => {
    window.chooseTurtle1NewbornBotMove = window.chooseTurtle1StandardBotMove = () => null;
  });
  return { page, context };
}
async function drag(page, from, to) {
  const a = await square(page, from).boundingBox();
  const b = await square(page, to).boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 });
  await page.mouse.up();
}
async function move(page, from, to) {
  await square(page, from).click();
  await square(page, to).click();
}
async function copyReplay(page, context, to, name) {
  await page.click("#copyHistoryButton");
  const text = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(text, /\[Variant "Turtle1"\]/);
  const replay = await context.newPage();
  await replay.goto(app + "replay/");
  await replay.fill("#notationInput", text);
  await replay.selectOption("#inputNotationSelect", "EN");
  await replay.click("#loadGameButton");
  await replay.click("#lastMoveButton");
  await replay.locator('#replayBoard [data-square="' + to + '"] img[src*="' + name + '."]').waitFor();
  await replay.close();
  return text;
}

try {
  for (const [color, mode] of [["w", "turtle-newborn"], ["b", "turtle-standard"]]) {
    const rank = color === "w" ? "1" : "8";
    const name = color === "w" ? "white" : "black";
    for (const side of ["k", "q"]) {
      const to = side === "k" ? "g" : "c";
      const place = side === "k" ? "f" : "d";
      const rights = color === "w" ? "KQ" : "kq";
      const fen = "r3k2r/8/8/8/8/8/8/R3K2R " + color + " " + rights + " - 0 1";
      const { page, context } = await open(fen, mode, color, {}, true);
      await (side === "k" ? move : drag)(page, "e" + rank, to + rank);
      assert.notEqual(await boardFen(page), fen, "castle " + color + " " + side);
      await ply(page, 1);
      await piece(page, to + rank, name + "-king");
      await piece(page, place + rank, name + "-rook");
      await page.waitForFunction(key => JSON.parse(localStorage.getItem(key))?.turtleMoveHistory?.length >= 1, key);
      const event = (await snap(page)).turtleMoveHistory[0];
      assert.equal(event.flags, side);
      assert.equal(event.fenBefore, fen);
      assert.equal(event.fenAfter.split(" ")[2], "-");
      if (color === "w" && side === "k") {
        await page.reload();
        await piece(page, "g1", "white-king");
        await page.click("#undoButton");
        await piece(page, "e1", "white-king");
        await page.click("#redoButton");
        await piece(page, "g1", "white-king");
        assert.match(await copyReplay(page, context, "g1", "white-king"), /O-O/);
        await screen(page, "turtle-castle");
      }
      await context.close();
    }
  }
  {
    const { page, context } = await open("k4r2/8/8/8/8/8/8/4K2R w K - 0 1", "turtle-newborn");
    await move(page, "e1", "g1");
    assert.match(await boardFen(page), /w K -/);
    await piece(page, "e1", "white-king");
    await context.close();
  }
  for (const [selected, target, name] of [["q", "a8", "queen"], ["r", "b8", "rook"], ["b", "a8", "bishop"], ["n", "b8", "knight"]]) {
    const { page, context } = await open("1r5k/P7/8/8/8/8/8/7K w - - 0 1", "turtle-standard", "w", {}, true);
    await (target === "a8" ? move : drag)(page, "a7", target);
    const popup = page.locator("#promotionModal");
    assert.equal(await popup.locator("button").count(), 4,
      JSON.stringify({ selected, target, mode: await page.inputValue("#modeSelect"), fen: await boardFen(page), errors }));
    assert.equal(await page.locator("#moveHistory [data-ply]").count(), 0);
    if (selected === "n") await screen(page, "turtle-promotion");
    await popup.locator('button:has(img[src*="white-' + name + '."])').click();
    await piece(page, target, "white-" + name);
    await ply(page, 1);
    const text = await copyReplay(page, context, target, "white-" + name);
    assert.ok(text.includes("=" + selected.toUpperCase()), text);
    await context.close();
  }
  for (const mode of ["turtle-newborn", "turtle-standard"]) {
    const { page, context } = await open("7k/8/8/8/3Pp3/8/8/7K b - d3 0 2", mode);
    await ply(page, 1);
    await piece(page, "d3", "black-pawn");
    assert.equal(await square(page, "d4").locator("img").count(), 0);
    await page.waitForFunction(key => JSON.parse(localStorage.getItem(key))?.turtleMoveHistory?.length > 0, key);
    assert.equal((await snap(page)).turtleMoveHistory[0].capturedSquare, "d4");
    assert.match(await copyReplay(page, context, "d3", "black-pawn"), /exd3/);
    await screen(page, "turtle-ep-" + mode);
    await context.close();
  }
  for (const [fen, mode, destination, name, notation] of [
    ["4k2r/8/8/8/8/8/8/K7 b k - 0 1", "turtle-newborn", "g8", "black-king", "O-O"],
    ["7k/8/8/8/8/8/p7/7K b - - 0 1", "turtle-standard", "a1", "black-queen", "a1=Q"]
  ]) {
    const { page, context } = await open(fen, mode);
    await ply(page, 1);
    await piece(page, destination, name);
    assert.equal(await page.locator('#moveHistory [data-ply="1"]').textContent(), notation);
    await context.close();
  }
  {
    const fen = "7k/5Q2/6K1/8/8/8/8/8 w - - 0 1";
    const { page, context } = await open(fen, "turtle-standard");
    await move(page, "f7", "f8");
    await ply(page, 2);
    await page.waitForFunction(key => JSON.parse(localStorage.getItem(key))?.awaitingTurtleKingCapture === true, key);
    const data = await snap(page);
    assert.ok(data.turtleMoveHistory[1].isLastResistance);
    await page.reload();
    const capture = await page.evaluate(() => Turtle1BotContext.getAllTurtlePseudoMoves("w").find(move => move.captured === "k"));
    await move(page, capture.from, capture.to);
    await ply(page, 3);
    await page.waitForFunction(key => JSON.parse(localStorage.getItem(key))?.turtleWinner === "w", key);
    assert.ok((await snap(page)).turtleGameOver);
    assert.match(await copyReplay(page, context, capture.to, "white-" + ({ q: "queen", k: "king" })[capture.piece]), /xK/);
    await screen(page, "turtle-last-resistance");
    await context.close();
  }
  {
    const fen = "4k3/8/8/8/8/8/8/4K2R w K - 0 3";
    const h = [
      ["h1","h2","r","w","4k3/8/8/8/8/8/8/4K2R w K - 0 1","4k3/8/8/8/8/8/7R/4K3 b K - 0 1"],
      ["e8","e7","k","b","4k3/8/8/8/8/8/7R/4K3 b K - 0 1","8/4k3/8/8/8/8/7R/4K3 w K - 0 2"],
      ["h2","h1","r","w","8/4k3/8/8/8/8/7R/4K3 w K - 0 2","8/4k3/8/8/8/8/8/4K2R b K - 0 2"],
      ["e7","e8","k","b","8/4k3/8/8/8/8/8/4K2R b K - 0 2",fen]
    ].map(([from,to,piece,color,fenBefore,fenAfter]) => ({ from,to,piece,color,fenBefore,fenAfter,san:piece.toUpperCase()+to }));
    const { page, context } = await open(fen, "turtle-newborn", "w", { turtleStateVersion: undefined, turtleMoveHistory: h });
    await ply(page, 4);
    assert.match(await boardFen(page), /w - - 4 3$/);
    await move(page, "e1", "g1");
    await ply(page, 4);
    await context.close();
  }
  assert.deepEqual(errors, []);
  console.log("PASS Turtle 1 both modes, four castles, attacked route, four promotions, Bot en passant, Undo/Redo, F5, Replay, Last Resistance and legacy rights");
} finally {
  await browser.close();
  local?.server.close();
}
