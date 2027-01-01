import { RULE_VERSION } from "./engine.mjs";
import { LEVELS, fallbackMove } from "./bot.mjs";

export function createBotController({ current, apply, thinking, makeWorker = () =>
  new Worker(new URL("./bot-worker.mjs", import.meta.url), { type: "module" }) }) {
  let working = null;
  let worker = null;
  let sequence = 0;

  function removeWorker() {
    worker?.terminate();
    worker = null;
  }

  function clear() {
    const job = working;
    if (!job) return null;
    clearTimeout(job.timer);
    working = null;
    return job;
  }

  function finish(answer, failed = false) {
    const job = clear();
    if (!job) return;
    if (failed) removeWorker();
    thinking(false);
    if (!current(job.state)) return;
    if (answer && apply(answer)) return;
    const move = fallbackMove(job.state);
    if (move && current(job.state)) apply({ move, fallback: true });
  }

  function schedule(state, level, drawAvailable) {
    if (working || !current(state)) return;
    const id = ++sequence;
    working = { id, state, timer: null };
    thinking(true);
    try {
      if (!worker) {
        const instance = makeWorker();
        worker = instance;
        instance.onmessage = ({ data }) => {
          if (worker !== instance || working?.id !== data?.id) return;
          finish(data.error ? null : data, Boolean(data.error));
        };
        instance.onerror = event => {
          event.preventDefault();
          if (worker === instance) finish(null, true);
        };
        instance.onmessageerror = () => {
          if (worker === instance) finish(null, true);
        };
      }
      working.timer = setTimeout(() => finish(null, true), LEVELS[level].budgetMs + 160);
      worker.postMessage({ id, ruleVersion: RULE_VERSION, seat: state.turn, state, level, drawAvailable });
    } catch {
      // Leave a frame for the brief status update even when Worker creation fails.
      if (working) {
        clearTimeout(working.timer);
        working.timer = setTimeout(() => finish(null, true), 0);
      }
    }
  }

  function cancel() {
    if (clear()) {
      removeWorker();
      thinking(false);
    }
  }

  return {
    schedule, cancel,
    dispose() {
      cancel();
      removeWorker();
    }
  };
}
