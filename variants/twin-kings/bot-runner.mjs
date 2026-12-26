import { BOT_BUDGET_MS, legalFallback, moveKey } from "./bot-search.mjs";

export const BOT_WATCHDOG_MS = 2_750;

export function createBotRunner({
  createWorker = () => new Worker(new URL("./bot-worker.mjs", import.meta.url), { type: "module" }),
  watchdogMs = BOT_WATCHDOG_MS
} = {}) {
  let pending = null;
  let sequence = 0;

  function release(ticket) {
    clearTimeout(ticket.timer);
    ticket.worker?.terminate();
    pending = null;
  }

  function cancel() {
    if (!pending) return;
    const ticket = pending;
    release(ticket);
    ticket.resolve(null);
  }

  function request(game, gameId) {
    cancel();
    if (game.status().state !== "ongoing") return Promise.resolve(null);
    const moves = game.legalMoves();
    const legal = new Map(moves.map(move => [moveKey(move), move]));
    const fallback = legalFallback(moves);
    if (!fallback) return Promise.resolve(null);
    const state = game.exportState();
    return new Promise(resolve => {
      const ticket = { id: ++sequence, resolve, worker: null, timer: null, best: null };
      pending = ticket;
      function finish(answer) {
        if (pending !== ticket) return;
        release(ticket);
        resolve(answer);
      }
      function fail(reason) {
        finish({ move: ticket.best ?? fallback, fallback: true, reason });
      }
      ticket.timer = setTimeout(() => fail("timeout"), watchdogMs);
      try {
        const worker = createWorker();
        ticket.worker = worker;
        worker.onmessage = ({ data }) => {
          if (pending !== ticket || data?.id !== ticket.id || data.gameId !== gameId) return;
          if (data.type === "error") {
            fail("worker");
            return;
          }
          if (data.type !== "best" && data.type !== "result") return;
          const move = data.move && legal.get(moveKey(data.move));
          if (!move) {
            fail("invalid-move");
          } else if (data.type === "best") {
            ticket.best = move;
          } else {
            finish({ move, fallback: data.fallback === true, depth: data.depth, nodes: data.nodes, elapsedMs: data.elapsedMs });
          }
        };
        worker.onerror = event => {
          event.preventDefault?.();
          fail("worker");
        };
        worker.onmessageerror = () => fail("worker");
        worker.postMessage({ id: ticket.id, gameId, state, budgetMs: BOT_BUDGET_MS });
      } catch {
        fail("unavailable");
      }
    });
  }

  return { request, cancel };
}
