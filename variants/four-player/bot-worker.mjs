import { RULES_VERSION } from "./rules.mjs";
import { search } from "./bot.mjs";

self.addEventListener("message", event => {
  const { id, state, budgetMs } = event.data;
  try {
    if (state.rulesVersion !== RULES_VERSION) throw new Error("Unsupported rules version");
    self.postMessage({ id, ...search(state, { budgetMs }) });
  } catch (error) {
    self.postMessage({ id, error: error.message });
  }
});
