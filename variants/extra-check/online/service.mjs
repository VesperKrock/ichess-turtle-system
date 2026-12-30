import * as chessModule from "../../../chess.js";
import * as rulesModule from "../rules.js";
import { onlineService } from "../../twin-kings/online/service.mjs";

const Chess = chessModule.Chess ?? globalThis.Chess;
const rules = rulesModule.default ?? globalThis.IChessExtraRules;
export const version = "extra-8x8.v1";

function parseTimeControl(preset, value) {
  if (preset !== "custom" || !value) return null;
  const { type, baseMinutes, incrementSeconds, delaySeconds } = value;
  if (type === "none") return { baseMs: 0, incrementMs: 0, delayMs: 0, untimed: true };
  if (!["increment", "delay"].includes(type) || !Number.isInteger(baseMinutes) ||
      baseMinutes < 0 || baseMinutes > 180 || !Number.isInteger(incrementSeconds) ||
      incrementSeconds < 0 || incrementSeconds > 60 || !Number.isInteger(delaySeconds) ||
      delaySeconds < 0 || delaySeconds > 60 || (type === "increment" ? !baseMinutes : !baseMinutes && !delaySeconds)) return null;
  return {
    baseMs: baseMinutes * 60000,
    incrementMs: type === "increment" ? incrementSeconds * 1000 : 0,
    delayMs: type === "delay" ? delaySeconds * 1000 : 0
  };
}

export function variantOnlineService(store, options = {}) {
  const services = Object.fromEntries(Object.keys(rules.names).map(id => [id, onlineService(store, {
    ...options,
    rules: {
      variantId: id,
      rulesVersion: version,
      createGame: () => rules.create(Chess, id),
      fromState: state => rules.fromState(Chess, id, state),
      promotion: ["q", "r", "b", "n", undefined],
      parseTimeControl: input => parseTimeControl("custom", input)
    },
    timeControl: parseTimeControl,
    namedSeats: true
  })]));
  return (input, token) => rules.isVariant(input?.variantId)
    ? services[input.variantId](input, token)
    : { status: 400, body: { ok: false, reason: "variant" } };
}
