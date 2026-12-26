import { searchMove } from "./bot-search.mjs";

self.onmessage = ({ data }) => {
  const { id, gameId, state, budgetMs } = data;
  try {
    const result = searchMove(state, {
      budgetMs,
      onBest: ({ move }) => self.postMessage({ type: "best", id, gameId, move })
    });
    self.postMessage({ type: "result", id, gameId, ...result });
  } catch {
    self.postMessage({ type: "error", id, gameId });
  }
};
