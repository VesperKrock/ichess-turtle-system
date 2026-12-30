import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { serveGameplay } from "../four-player/qa/serve-gameplay.mjs";
import { onlineHTTP } from "../twin-kings/online/service.mjs";
import { variantOnlineService, version } from "./online/service.mjs";

const paths = {
  "three-check": ["e2e4", "d7d5", "f1b5", "c7c6", "b5c6", "b8d7", "c6d7"],
  "king-of-the-hill": ["e2e4", "a7a6", "e1e2", "a6a5", "e2e3", "a5a4", "e3d4"]
};
const evidence = resolve(process.env.ICHESS_EXTRA_QA ?? "variants/_handoff/extra-8x8-evidence");
await mkdir(evidence, { recursive: true });
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : "playwright");
const live = process.env.ICHESS_EXTRA_QA_URL;
const staged = Boolean(live && process.env.ICHESS_EXTRA_QA_STAGED === "1");
const memory = new Map();
const row = data => data ? { state: structuredClone(data.state), now: Date.now() } : null;
let code = 729416;
const store = {
  read: key => row(memory.get(key)),
  owner: owner => row(Array.from(memory.values()).find(value => value.owner === owner)),
  create(key, owner, state) {
    if (memory.has(key)) return null;
    const data = { owner, state: structuredClone(state) };
    memory.set(key, data);
    return row(data);
  },
  cas(key, revision, state) {
    const data = memory.get(key);
    if (data?.state.revision !== revision) return null;
    data.state = structuredClone(state);
    return row(data);
  },
  admit: () => true,
  legacyExists: () => false
};
const handler = variantOnlineService(store, { allocate: () => String(++code) });
const local = live && !staged ? null : await serveGameplay(0, live ? null : (request, origin) => onlineHTTP(handler, new Set([origin]))(request));
const url = live ?? local.origin + "/ichess-turtle-system/";
const browser = await chromium.launch({ channel: "chrome" });
const errors = [];
const sq = (page, square) => page.locator('#board [data-square="' + square + '"]');
const waitPly = (page, ply) => page.waitForFunction(count => document.querySelectorAll("#moveHistory [data-ply]").length === count, ply);

async function open() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ["clipboard-read", "clipboard-write"] });
  if (staged) await context.route("**/*", async route => {
    const remote = route.request().url();
    if (!remote.startsWith(url)) return route.continue();
    const path = new URL(remote).pathname;
    if (path.endsWith("/supabase-config.public.js")) {
      const body = await readFile(new URL("../../supabase-config.public.js", import.meta.url));
      return route.fulfill({ contentType: "text/javascript", body });
    }
    if (path.endsWith("/supabase-config.js")) return route.fulfill({ contentType: "text/javascript", body: "" });
    const response = await route.fetch({ url: local.origin + path });
    const headers = response.headers();
    const csp = headers["content-security-policy"];
    if (csp) headers["content-security-policy"] = csp.replace("connect-src 'self'",
      "connect-src 'self' https://wbdegnlpcetjugkqaszn.supabase.co");
    return route.fulfill({ response, headers });
  });
  if (!live) await context.addInitScript(() => {
    window.IChessExtraOnlineConfig = { enabled: true, url: "/extra-8x8-qa" };
  });
  const page = await context.newPage();
  page.setDefaultTimeout(16000);
  page.on("pageerror", error => errors.push(error.message));
  if (live) page.on("response", async response => {
    if (!response.url().endsWith("/functions/v1/extra-8x8-online")) return;
    const body = response.request().postDataJSON?.();
    if (!body || body.op === "snapshot") return;
    const result = await response.json().catch(() => ({}));
    console.log(JSON.stringify({ action: body.kind ?? body.op, status: response.status(), reason: result.reason }));
  });
  page.on("requestfailed", request => {
    if (request.url().endsWith("/functions/v1/extra-8x8-online")) {
      console.log(JSON.stringify({ action: "network", error: request.failure()?.errorText }));
    }
  });
  page.on("console", message => {
    if (message.type() === "error" && !message.text().startsWith("Failed to load resource:")) errors.push(message.text());
  });
  await page.goto(url);
  return [context, page];
}

async function mode(page, variant) {
  await page.selectOption("#chessTypeSelect", "variants");
  await page.selectOption("#variantSelect", variant);
  await page.selectOption("#twinKingsModeSelect", "online");
  await page.click("#applySettingsButton");
  await page.locator("#onlineEntryPanel").waitFor();
}

const file = name => resolve(evidence, (staged ? "staged-" : live ? "live-" : "local-") + name + ".png");

try {
  for (const [variant, moves] of Object.entries(paths)) {
    const [whiteContext, white] = await open();
    const [blackContext, black] = await open();
    await mode(white, variant);
    await white.selectOption("#onlineTimePresetSelect", "10+5");
    await white.click("#onlineCreateRoomButton");
    await white.locator("#onlineRoomModal").waitFor();
    const roomCode = await white.locator("#onlineRoomCodeValue").innerText();
    assert.match(roomCode, /^\d{6}$/);
    await white.click("#onlineInviteLinkButton");
    const invite = new URL(await white.evaluate(() => navigator.clipboard.readText()));
    assert.equal(invite.searchParams.get("variant"), variant);
    assert.equal(invite.searchParams.get("room"), roomCode);

    if (variant === "three-check") {
      await mode(black, variant);
      await black.click("#onlineShowJoinButton");
      await black.locator("#onlineJoinCodeInput").evaluate((field, code) => {
        field.value = code;
        field.dispatchEvent(new Event("input", { bubbles: true }));
      }, roomCode);
      await black.click("#onlineJoinRoomButton");
    } else {
      await black.goto(invite.href);
    }
    await black.locator("#onlineRoomModal").waitFor();
    assert.equal(await black.locator("#onlineRoomCodeValue").innerText(), roomCode);
    await white.screenshot({ path: file(variant + "-lobby") });
    await white.click("#onlineReadyButton");
    await black.waitForFunction(() => /sẵn sàng|ready/i.test(document.querySelector("#onlineWhiteValue").textContent));
    await black.click("#onlineReadyButton");
    await Promise.all([white, black].map(page => page.locator("#onlineRoomModal").waitFor({ state: "hidden" })));
    const activeClocks = white.locator(".online-board-player--active");
    assert.equal(await activeClocks.count(), 1);

    const forbidden = await black.evaluate(async ({ variantId, roomCode, version }) => {
      const config = window.IChessExtraOnlineConfig;
      const { token } = JSON.parse(localStorage.getItem("ichessVariants." + variantId + ".online-seat.v1"));
      const call = async payload => {
        const reply = await fetch(config.url, {
          method: "POST", headers: { "Content-Type": "application/json",
            ...(config.publishableKey ? { apikey: config.publishableKey } : {}), "x-tk-seat": token },
          body: JSON.stringify({ ...payload, code: roomCode, variantId, rulesVersion: version })
        });
        return reply.json();
      };
      const { snapshot } = await call({ op: "snapshot" });
      const args = { op: "action", id: crypto.randomUUID(), revision: snapshot.revision, gameNumber: snapshot.gameNumber };
      return [
        (await call({ ...args, kind: "finish", result: "black-win" })).reason,
        (await call({ ...args, kind: "move", from: "e7", to: "e5", lives: { w: 0, b: 0 } })).reason
      ];
    }, { variantId: variant, roomCode, version });
    assert.deepEqual(forbidden, ["input", "not-your-turn"]);

    for (const [index, path] of moves.entries()) {
      const page = index % 2 === 0 ? white : black;
      await sq(page, path.slice(0, 2)).click();
      await sq(page, path.slice(2)).click();
      await Promise.all([white, black].map(target => waitPly(target, index + 1)));
      if (index === 2) {
        await black.reload();
        await waitPly(black, index + 1);
        assert.equal(await black.evaluate(id => Boolean(localStorage.getItem("ichessVariants." + id + ".online-seat.v1")), variant), true);
        if (variant === "three-check") assert.equal(await sq(black, "e8").locator(".check-heart.spent").count(), 1);
      }
    }

    for (const page of [white, black]) {
      await page.locator("#gameOverOverlay").waitFor();
      assert.match(await page.locator("#gameOverReason").innerText(), variant === "three-check" ? /ba lần chiếu/i : /ngọn đồi/i);
    }
    await white.screenshot({ path: file(variant + "-win") });
    const history = await white.evaluate(id => Object.keys(localStorage).flatMap(key => {
      try {
        const value = JSON.parse(localStorage.getItem(key));
        return Array.isArray(value) ? value : [];
      } catch { return []; }
    }).find(item => item.variant === id && item.mode === "online"), variant);
    assert.equal(history.reason, variant === "three-check" ? "third-check" : "hill-win");
    assert.equal(history.plyCount, moves.length);
    assert.match(history.movesTextEn, /Result "1-0"/);

    await white.click("#newGameOverlayButton");
    await black.click("#onlineRematchAcceptButton");
    await Promise.all([white, black].map(page => waitPly(page, 0)));
    await black.click("#onlineModalLeaveButton");
    await black.waitForFunction(() => document.querySelector("#chessTypeSelect").value === "standard");
    await white.click("#onlineModalLeaveButton");
    await white.waitForFunction(() => document.querySelector("#chessTypeSelect").value === "standard");

    console.log("PASS", variant, staged ? "staged UI with Production Edge" : live ? "Production" : "local HTTP", "two Chrome contexts, code/invite, clock, wrong-turn rejection, F5, winner, History, rematch and leave");
    await blackContext.close();
    await whiteContext.close();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  local?.server.close();
}
