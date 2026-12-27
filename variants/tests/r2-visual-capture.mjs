import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { decodeReview } from "../twin-kings/manual-review.mjs";

const sizes = [[1440, 900], [1280, 720], [390, 844], [360, 640]];
const opening = [
  "d2d4", "d7d5", "c2c4", "e7e6", "b2b3", "b7b6", "e2e3", "a7a6", "f2f3", "f7f6",
  "h2h3", "h7h6", "g2g3", "g7g6", "a2a3", "c7c6", "a3a4", "a6a5", "h3h4", "h6h5"
];

export async function captureR2Comparison({ uiClient, evidence, counts }) {
  const standard = await uiClient({ width: 1440, height: 900 });
  const twin = await uiClient({ width: 1440, height: 900 });
  await twin.locator('#twinKingsModeSelect option[value="online"]').waitFor({ state: "attached" });
  await twin.selectOption("#chessTypeSelect", "variants");
  await twin.click("#applySettingsButton");
  await twin.locator("#twinKingsBoard .square").first().waitFor();
  assert.equal(await twin.locator("#twinKingsPlayersField").count(), 0);
  await twin.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await standard.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  const standardPanel = ".history-panel:not(#twinKingsHistoryPanel)";
  const pairs = [[standard, "std"], [twin, "tk"]];
  const measurements = [];

  async function capture(scene, fullPage, standardSelector, twinSelector) {
    for (const [width, height] of sizes) {
      const dimensions = [];
      for (const [page, label] of pairs) {
        await page.setViewportSize({ width, height });
        await page.evaluate(() => window.scrollTo(0, 0));
        const element = page.locator(label === "std" ? standardSelector : twinSelector);
        await element.waitFor({ state: "visible" });
        if (scene === "scoresheet") {
          const scroll = page.locator(label === "std" ? "#moveHistoryScroll" : "#twinKingsMoves");
          assert.ok(await scroll.evaluate(container => {
            container.scrollTop = container.scrollHeight;
            const lastRow = container.querySelector(".history-row:last-child").getBoundingClientRect();
            const panel = container.getBoundingClientRect();
            return lastRow.top >= panel.top && lastRow.bottom <= panel.bottom + 1;
          }));
        }
        await page.evaluate(() => Promise.all([...document.querySelectorAll("#board .square img, #twinKingsBoard .square img")]
          .filter(image => image.getClientRects().length).map(image => image.decode())));
        const bounds = await element.boundingBox();
        dimensions.push(bounds);
        assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= width + 1, scene + " " + label);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
        await page.screenshot({ path: path.join(evidence, "compare-" + scene + "-" + width + "x" + height + "-" + label + ".png"),
          fullPage, animations: "disabled" });
      }
      assert.ok(Math.abs(dimensions[0].width - dimensions[1].width) <= 1.5,
        scene + " width at " + width + ": " + dimensions.map(box => box.width).join(" / "));
      if (fullPage) {
        // On mobile, Standard keeps its material strip and sizes its card by content.
        const tolerance = width > 980 ? 2 : 50;
        assert.ok(Math.abs(dimensions[0].height - dimensions[1].height) <= tolerance,
          scene + " history height at " + width + ": " + dimensions.map(box => box.height).join(" / "));
      }
      measurements.push({ scene, viewport: { width, height }, standard: dimensions[0], twin: dimensions[1] });
    }
  }

  await capture("local", true, standardPanel, "#twinKingsHistoryPanel");
  for (const [page, label] of pairs) {
    await page.evaluate(({ opening, board }) => {
      for (const move of opening) {
        for (const square of [move.slice(0, 2), move.slice(2)]) {
          document.querySelector(board + ' [data-square="' + square + '"]').click();
        }
      }
    }, { opening, board: label === "std" ? "#board" : "#twinKingsBoard" });
  }
  await standard.locator("#moveHistory .history-row").last().waitFor();
  assert.equal(await standard.locator("#moveHistory .history-row").count(), 10);
  assert.equal(await twin.locator("#twinKingsMoves .history-row").count(), 10);
  await capture("scoresheet", true, standardPanel, "#twinKingsHistoryPanel");
  await standard.click("#copyHistoryButton");
  await standard.locator("#copyHistoryButton").getByText("✓").waitFor();
  const classic = await standard.evaluate(() => navigator.clipboard.readText());
  assert.match(classic, /^1\. d4 d5/);
  const classicReplay = await standard.context().newPage();
  await classicReplay.goto(new URL("replay/", standard.url()).href);
  await classicReplay.fill("#notationInput", classic);
  await classicReplay.click("#loadGameButton");
  await classicReplay.locator("#moveList .move-row").last().getByText("h5").waitFor();
  assert.equal(await classicReplay.locator("#moveList .move-row").count(), 10);
  await classicReplay.close();
  await twin.click("#twinKingsCopyHistoryButton");
  await twin.locator("#twinKingsCopyHistoryButton").getByText("✓").waitFor();
  const variant = await twin.evaluate(() => navigator.clipboard.readText());
  assert.match(variant, /^TK\r?\n1\. d4 d5/);
  assert.equal(decodeReview(variant).moves.length, 20);

  await standard.selectOption("#modeSelect", "online");
  await standard.click("#applySettingsButton");
  await twin.selectOption("#twinKingsModeSelect", "online");
  await twin.click("#applySettingsButton");
  assert.ok(await twin.locator("#twinKingsBoard").isVisible());
  await twin.selectOption("#tkoPreset", "15+10");
  await capture("create", false, "#onlineEntryPanel .online-entry-card", "#tkoEntryDialog");
  await standard.click("#onlineShowJoinButton");
  await twin.click('#tkoEntryDialog [data-command="join-step"]');
  await capture("join", false, "#onlineEntryPanel .online-entry-card", "#tkoEntryDialog");
  await twin.click('#tkoEntryDialog [data-code-key="1"]');
  assert.equal(await twin.inputValue("#tkoCode"), "1");
  await twin.click('#tkoEntryDialog [data-code-key="delete"]');
  assert.equal(await twin.inputValue("#tkoCode"), "");
  await standard.click("#onlineJoinBackButton");
  await twin.click('#tkoEntryDialog [data-command="join-back"]');
  for (const [page] of pairs) await page.setViewportSize({ width: 1440, height: 900 });
  const standardCreates = counts.standardCreates;
  const twinCreates = counts.twinCreates;
  await standard.click("#onlineCreateRoomButton");
  await standard.locator("#onlineRoomModal").waitFor({ state: "visible" });
  assert.equal(counts.standardCreates, standardCreates + 1);
  assert.equal(counts.twinCreates, twinCreates);
  await twin.click('#tkoEntryDialog [data-command="create"]');
  await twin.locator("#tkoRoomDialog").waitFor({ state: "visible" });
  assert.equal(counts.standardCreates, standardCreates + 1);
  assert.equal(counts.twinCreates, twinCreates + 1);
  await capture("room", false, "#onlineRoomModal .online-room-modal__card", "#tkoRoomDialog");
  const code = await twin.locator("#tkoHeading").textContent();
  await twin.click('[data-command="copy-code"]');
  await twin.locator("#tkoMessage").getByText(/Đã sao chép mã bàn/).waitFor();
  assert.equal(await twin.evaluate(() => navigator.clipboard.readText()), code);
  assert.ok(await standard.locator("#twinKingsBoard").isHidden());
  assert.ok(await twin.locator("#onlineRoomModal").isHidden());
  const collision = code.slice(3);
  const collisionHost = await uiClient({ width: 1280, height: 720 });
  await collisionHost.selectOption("#modeSelect", "online");
  await collisionHost.click("#applySettingsButton");
  await collisionHost.evaluate(value => { Math.random = () => (Number(value) + 0.25) / 1_000_000; }, collision);
  await collisionHost.click("#onlineCreateRoomButton");
  await collisionHost.waitForFunction(value => document.querySelector("#onlineRoomCodeValue")?.textContent === value, collision);
  const guest = await uiClient({ width: 1280, height: 720 });
  await guest.locator('#twinKingsModeSelect option[value="online"]').waitFor({ state: "attached" });
  await guest.selectOption("#modeSelect", "online");
  await guest.click("#applySettingsButton");
  await guest.click("#onlineShowJoinButton");
  await guest.fill("#onlineJoinCodeInput", collision);
  await guest.press("#onlineJoinCodeInput", "Enter");
  await guest.locator('#onlineEntryMessage[data-message-key="onlineJoinAmbiguous"]').waitFor();
  await guest.fill("#onlineJoinCodeInput", "STD-" + collision);
  await guest.press("#onlineJoinCodeInput", "Enter");
  await guest.waitForFunction(value => document.querySelector("#onlineRoomCodeValue")?.textContent === value, collision);
  assert.ok(await guest.locator('#board [data-square="d1"].white-piece').isVisible());
  assert.ok(await guest.locator("#twinKingsBoard").isHidden());
  const invited = await uiClient({ width: 1280, height: 720 });
  const invite = new URL(invited.url());
  invite.searchParams.set("tk", collision);
  await invited.goto(invite.href);
  await invited.locator('#twinKingsBoard [data-square="a1"][data-piece="K"]').waitFor();
  assert.ok(await invited.locator("#onlineRoomModal").isHidden());
  for (const page of [collisionHost, guest, invited]) await page.context().close();
  await standard.context().close();
  await twin.context().close();
  await writeFile(path.join(evidence, "paired-geometry.json"), JSON.stringify(measurements, null, 2) + "\n");
}
