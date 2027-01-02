import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { randomBytes, randomUUID } from "node:crypto";
import { POLYGONS } from "../geometry.mjs";
import { checkingSeats } from "../engine.mjs";
import { attacksBySeat } from "../movement.mjs";
import { composedPosition, PLAYTESTS } from "../playtest-positions.mjs";
import { serveManagedPreview } from "./serve-managed.mjs";
import { managedAPI, prepareQAState, readRoom } from "./managed-room.mjs";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : "playwright");
const pages = process.argv.includes("--pages");
const { origin, server } = pages ? { origin: "https://vesperkrock.github.io/ichess-turtle-system" } :
  process.argv.includes("--running") ? { origin: "http://127.0.0.1:8795" } : await serveManagedPreview();
const site = origin + "/?3pc=1&online=1";
const browser = await chromium.launch({ channel: "chrome" });
const output = process.env.THREE_PLAYER_ONLINE_EVIDENCE ?? join(tmpdir(), "ichess-3pc-production-r3c", "human-qa");
await mkdir(output, { recursive: true });
const events = [];
const issues = [];
const seats = ["white", "red", "black"];
const command = (page, value) => page.locator('[data-command="' + value + '"]');
const cell = (page, id) => page.locator('[data-cell="' + id + '"]');
const turn = (page, seat) => page.locator('.three-player-seats [data-seat="' + seat + '"][aria-current=true]').waitFor();
const phase = (page, value) => page.locator('.three-player-online[data-phase="' + value + '"]').waitFor();
const seatHeld = (page, seat) => page.locator('.three-player-online[data-you="' + seat + '"]').waitFor();
const atRevision = (page, revision) => page.waitForFunction(value =>
  +document.querySelector(".three-player-online").dataset.revision >= value, revision);
const record = (name, details = {}) => { events.push({ name, ...details }); console.log(JSON.stringify(events.at(-1))); };

const players = await Promise.all(seats.map(async (seat, i) => {
  const touch = i === 2;
  const context = await browser.newContext(touch ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } :
    { viewport: { width: 1366, height: 768 } });
  const page = await context.newPage();
  page.setDefaultTimeout(17000);
  page.on("pageerror", error => issues.push(error.message));
  page.on("response", response => {
    const url = new URL(response.url());
    if (url.origin === new URL(site).origin && response.status() >= 400 &&
        !["/favicon.ico", "/ichess-turtle-system/supabase-config.js"].includes(url.pathname)) {
      issues.push(url.pathname + " " + response.status());
    }
  });
  return { seat, touch, context, page };
}));
const [white, red, black] = players;
let key;
let endpoint;

async function tap(player, id) {
  const [x, y] = await cell(player.page, id).evaluate((node, [x, y]) => {
    const point = new DOMPoint(x, y).matrixTransform(node.getScreenCTM());
    return [point.x, point.y];
  }, POLYGONS[id].center);
  await (player.touch ? player.page.touchscreen.tap(x, y) : player.page.mouse.click(x, y));
}

async function play(index, from, to, promotion) {
  const player = players[index];
  await turn(player.page, player.seat);
  await player.page.locator(".three-player-viewport").scrollIntoViewIfNeeded();
  await tap(player, from);
  await player.page.locator('[data-cell="' + to + '"].is-target').waitFor();
  await tap(player, to);
  if (promotion) {
    const options = player.page.locator(".three-player-promotion [data-promotion]");
    await options.first().waitFor();
    assert.deepEqual((await options.evaluateAll(nodes => nodes.map(node => node.dataset.promotion))).sort(), ["b", "n", "q", "r"]);
    await player.page.locator('[data-promotion="' + promotion + '"]').click();
  }
}

async function lobby(mode) {
  await white.page.goto(site);
  ({ key, endpoint } = await white.page.evaluate(() => window.IChessThreePlayerOnline));
  await white.page.locator("#threePlayerRuleset").selectOption(mode);
  await white.page.locator('[data-form="host"] select[name="minutes"]').selectOption("3");
  const created = white.page.waitForResponse(response => response.url() === endpoint && response.request().method() === "POST" &&
    response.request().postDataJSON().type === "create");
  await white.page.locator('[data-form="host"] button').click();
  assert.equal((await created).status(), 200);
  await seatHeld(white.page, "white");
  const code = await white.page.locator("[data-room-code]").textContent();
  assert.match(code, /^\d{6}$/);
  for (const player of [red, black]) {
    await player.page.goto(site);
    await player.page.locator('[data-form="observe"] input').fill(code);
    await player.page.locator('[data-form="observe"] button').click();
    await phase(player.page, "lobby");
    await player.page.locator('[data-form="join"] select').selectOption(player.seat);
    await player.page.locator('[data-form="join"] button').click();
    await seatHeld(player.page, player.seat);
  }
  await Promise.all(players.map(({ page }) => command(page, "ready").click()));
  await command(white.page, "start").click();
  await Promise.all(players.map(({ page }) => phase(page, "playing")));
  const owner = await white.page.evaluate(code => JSON.parse(localStorage.getItem("iChess.3pc.online.v1." + code)), code);
  const view = await readRoom(key, code, owner);
  assert.deepEqual(Object.keys(view.seats).sort(), [...seats].sort());
  assert.ok(seats.every(seat => view.seats[seat].kind === "human" && view.seats[seat].ready));
  assert.match(view.match.id, /^[0-9a-f-]{36}$/);
  assert.equal(view.rulesetId, mode);
  return { code, owner };
}

async function waitView(room, check) {
  const deadline = Date.now() + 15000;
  for (;;) {
    const view = await readRoom(key, room.code, room.owner);
    if (check(view)) return view;
    if (Date.now() > deadline) throw new Error("Managed room did not reach expected state " + room.code);
    await new Promise(resolve => setTimeout(resolve, 350));
  }
}

async function fixture(room, position, timeoutMs) {
  const view = await readRoom(key, room.code, room.owner);
  const written = prepareQAState(output, view, room.owner, { position, timeoutMs });
  if (!timeoutMs) await Promise.all(players.map(({ page }) => atRevision(page, written.revision)));
  return written;
}

async function resign(room, side) {
  const player = players[seats.indexOf(side)];
  const before = await readRoom(key, room.code, room.owner);
  await atRevision(player.page, before.revision);
  const ack = player.page.waitForResponse(response => response.url() === endpoint && response.request().method() === "POST" &&
    response.request().postDataJSON().type === "forfeit");
  player.page.once("dialog", dialog => dialog.accept());
  await command(player.page, "forfeit").click();
  const response = await ack;
  assert.equal(response.status(), 200, (await response.json()).error ?? "Resignation response");
  const view = await waitView(room, view => view.phase === "finished" ||
    view.match.position.activeSeats.length < 3 && !view.match.position.activeSeats.includes(side));
  return view;
}

async function rematch(room) {
  const finished = await readRoom(key, room.code, room.owner);
  assert.equal(finished.phase, "finished");
  await Promise.all(players.map(({ page }) => command(page, "rematch").click()));
  const view = await waitView(room, v => v.phase === "playing" && v.match.id !== finished.match.id);
  assert.equal(view.past.id, finished.match.id);
  assert.deepEqual(view.match.actions, []);
  await Promise.all(players.map(({ page }) => atRevision(page, view.revision)));
  return view;
}

async function opening(room, retry = false) {
  const initial = await readRoom(key, room.code, room.owner);
  assert.equal(initial.match.position.ply, 0);
  const invalid = { type: "move", actionId: randomUUID(), code: room.code, revision: initial.revision,
    matchId: initial.match.id, from: "W-e2", to: "W-e4" };
  const stranger = await managedAPI(key, invalid, randomBytes(32).toString("hex"));
  assert.deepEqual(stranger, { status: 403, body: { error: "seat-token-required" } });
  const redToken = await red.page.evaluate(code => JSON.parse(localStorage.getItem("iChess.3pc.online.v1." + code)), room.code);
  const wrongSeat = await managedAPI(key, invalid, redToken);
  assert.deepEqual(wrongSeat, { status: 403, body: { error: "not-your-turn" } });
  const attempts = [];
  let firstAck = null;
  if (retry) {
    await white.page.route(endpoint, async route => {
      if (route.request().method() !== "POST" || route.request().postDataJSON().type !== "move") return route.continue();
      const body = route.request().postDataJSON();
      attempts.push(body.actionId);
      if (attempts.length > 1) return route.continue();
      const response = await route.fetch();
      firstAck = { status: response.status(), revision: (await response.json()).revision };
      return route.abort("connectionreset");
    });
  }
  await play(0, "W-e2", "W-e4");
  await turn(white.page, "red");
  if (retry) {
    await white.page.unroute(endpoint);
    assert.deepEqual(firstAck, { status: 200, revision: initial.revision + 1 });
    assert.equal(attempts.length, 2);
    assert.equal(attempts[0], attempts[1]);
    const after = await readRoom(key, room.code, room.owner);
    assert.equal(after.revision, initial.revision + 1);
    assert.equal(after.match.actions.length, 1);
    await red.context.setOffline(true);
    await new Promise(resolve => setTimeout(resolve, 1500));
    const disconnected = await readRoom(key, room.code, room.owner);
    assert.equal(disconnected.match.position.turn, "red");
    assert.deepEqual(disconnected.match.position.activeSeats, seats);
    assert.ok(disconnected.serverNow - disconnected.match.clock.since >= 1000);
    await red.context.setOffline(false);
    await Promise.all(players.map(({ page }) => page.reload()));
    await Promise.all(players.map(({ page, seat }) => seatHeld(page, seat)));
    assert.equal((await readRoom(key, room.code, room.owner)).match.clock.since, disconnected.match.clock.since);
  }
  await play(1, "R-e2", "R-e4");
  await play(2, "B-e2", "B-e4");
  const next = await waitView(room, v => v.match.position.ply === 3);
  assert.equal(next.match.position.turn, "white");
  assert.equal(next.revision, initial.revision + 3);
  assert.deepEqual(next.match.actions.map(action => action.from), ["W-e2", "R-e2", "B-e2"]);
  assert.ok(next.match.clock.since >= initial.match.clock.since);
  for (const { page } of players) assert.equal(await page.locator(".three-player-seats time:visible").count(), 3);
  record("opening, strict seats, authoritative revision and clock", { room: room.code, ruleset: next.rulesetId, retry, f5: retry });
}

try {
  const first = await lobby("first-checkmate");
  await opening(first, true);
  const board = await black.page.locator(".three-player-viewport").evaluate(node =>
    node.clientHeight === node.scrollHeight && node.clientWidth === node.scrollWidth && node.getBoundingClientRect().bottom <= 844);
  assert.ok(board);
  await black.page.screenshot({ path: join(output, "human-mobile.png"), fullPage: true });
  await white.page.locator(".three-player-history summary").click();
  await white.page.locator("#threePlayerReplay").click();
  await white.page.locator("#threePlayerNext").click();
  await white.page.locator("#threePlayerLive").click();
  const deadline = await fixture(first, null, 6500);
  const flagged = await waitView(first, v => v.phase === "finished");
  assert.equal(flagged.revision, deadline.revision + 1);
  assert.equal(flagged.match.position.result.reason, "timeout");
  assert.equal(flagged.match.position.result.loser, "white");
  assert.deepEqual(flagged.match.position.result.drawnSeats, ["red", "black"]);
  assert.equal(flagged.match.clock.left.white, 0);
  record("First Checkmate real server timeout", { room: first.code, revision: flagged.revision });

  await rematch(first);
  await command(white.page, "past").click();
  await white.page.locator("#threePlayerLive").click();
  await fixture(first, composedPosition({ "W-e1": "Wk", "R-e1": "Rk", "B-e1": "Bk", "R-a2": "Wr" }));
  await play(0, "R-a2", "R-e2");
  const checked = await waitView(first, v => v.match.position.ply === 1);
  assert.deepEqual(checkingSeats(checked.match.position, "red"), ["white"]);
  await red.page.locator(".three-player-checks circle").first().waitFor();
  const resignation = await resign(first, "red");
  assert.equal(resignation.match.position.result.reason, "forfeit");
  assert.deepEqual(resignation.match.position.result.drawnSeats, ["white", "black"]);
  record("First Checkmate check, resignation, history, replay, rematch", { room: first.code });

  await rematch(first);
  await fixture(first, PLAYTESTS["last-two"].opening());
  await play(0, "R-c2", "R-a2");
  const mate = await waitView(first, v => v.phase === "finished");
  assert.deepEqual([mate.match.position.result.reason, mate.match.position.result.winner, mate.match.position.result.loser],
    ["checkmate", "white", "red"]);
  record("First Checkmate actual mate", { room: first.code });
  for (const [name, to, promotion] of [
    ["castling", "W-g1"], ["castling", "W-c1"], ["en-passant", "W-b4"],
    ...["q", "r", "b", "n"].map(piece => ["promotion", "R-b1", piece])
  ]) {
    await rematch(first);
    await fixture(first, PLAYTESTS[name].opening());
    if (name === "castling") await play(0, "W-e1", to);
    else if (name === "en-passant") {
      await play(0, "W-b2", to);
      await play(1, "W-a4", "W-b3");
    } else await play(0, "R-b2", to, promotion);
    const view = await waitView(first, v => v.match.position.ply === (name === "en-passant" ? 2 : 1));
    if (name === "castling") assert.equal(view.match.position.lastMove.kind, "castle");
    else if (name === "en-passant") {
      assert.equal(view.match.position.lastMove.kind, "en-passant");
      assert.equal(view.match.position.pieces["W-b4"], undefined);
    } else assert.equal(view.match.position.pieces[to].type, promotion);
    record(name, { room: first.code, to, promotion });
    if (view.phase === "playing") await resign(first, "black");
  }

  const last = await lobby("last-survivor");
  await opening(last);
  await fixture(last, null, 6500);
  const remaining = await waitView(last, v => v.match.position.activeSeats.length === 2);
  assert.deepEqual(remaining.match.position.activeSeats, ["red", "black"]);
  assert.equal(remaining.match.position.eliminations[0].reason, "timeout");
  assert.equal(remaining.match.clock.left.white, 0);
  assert.equal(attacksBySeat(remaining.match.position, "white").size, 0);
  await play(1, "R-d2", "R-d4");
  await play(2, "B-d2", "B-d4");
  const survivor = await resign(last, "black");
  assert.deepEqual([survivor.match.position.result.reason, survivor.match.position.result.winner], ["last-survivor", "red"]);
  record("Last Survivor real timeout, two further moves and resignation", { room: last.code });

  await rematch(last);
  await fixture(last, PLAYTESTS.elimination.opening());
  await play(1, "W-a2", "W-c3");
  const eliminated = await waitView(last, v => !v.match.position.activeSeats.includes("white"));
  assert.equal(eliminated.match.position.eliminations[0].reason, "capturable-king");
  assert.equal(eliminated.match.position.turn, "black");
  assert.equal(attacksBySeat(eliminated.match.position, "white").size, 0);
  assert.ok(eliminated.match.position.pieces["W-a1"]);
  await black.page.locator('[data-piece="white"].is-frozen').first().waitFor();
  await play(2, "W-a4", "W-a1");
  const captured = await waitView(last, v => v.match.position.ply === 2);
  assert.equal(captured.match.position.lastMove.captured.seat, "white");
  assert.equal((await resign(last, "red")).match.position.result.winner, "black");
  record("Last Survivor automatic elimination, frozen king capture, last survivor", { room: last.code });
  assert.deepEqual(issues, []);
} finally {
  await writeFile(join(output, "results.json"), JSON.stringify({ events, issues }, null, 2) + "\n");
  await browser.close();
  if (server) await new Promise(resolve => server.close(resolve));
}
