import { RULE_VERSION } from "./engine.mjs";
import { search } from "./bot.mjs";

self.addEventListener("message", ({ data }) => {
  const { id, ruleVersion, state, seat, level, drawAvailable } = data;
  try {
    if (ruleVersion !== RULE_VERSION || state.turn !== seat) throw new Error("Incompatible 3PC bot request");
    self.postMessage({ id, ...search(state, { level, drawAvailable }) });
  } catch (error) {
    self.postMessage({ id, error: error.message });
  }
});
