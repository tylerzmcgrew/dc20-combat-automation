/**
 * Floating text over tokens, like DAS: the Attack total over the attacker, the result over each target
 * (Miss, Hit, Heavy Hit, Brutal Hit, Critical), conditions gained and lost, "Reaction used", and Health
 * changes on every screen (DC20 itself only shows those to whoever made the change).
 */
import { t } from "../constants.mjs";
import { setting } from "./settings.mjs";
import { afterDice } from "./compat.mjs";

const seen = new Set();
const COLORS = { miss: "#c8c8c8", hit: "#ffffff", heavy: "#ffb347", brutal: "#ff5c5c", crit: "#ffd700",
  damage: "#e33b3b", heal: "#35c759", gain: "#f0c94a", lose: "#a0a0a0", reaction: "#e05aa8", roll: "#9ecbff" };

function float(token, text, color, { size = 28, delay = 0, anchor = "TOP" } = {}) {
  if (!token?.visible || !canvas.interface) return;
  const go = () => canvas.interface.createScrollingText(token.center, text, {
    anchor: CONST.TEXT_ANCHOR_POINTS[anchor], direction: CONST.TEXT_ANCHOR_POINTS.TOP,
    fontSize: size, fill: color, stroke: "#000000", strokeThickness: 5, jitter: 0.3, duration: 2400
  });
  delay ? setTimeout(go, delay) : go();
}

const tokensOf = actor => actor?.getActiveTokens?.(true, false) ?? [];

function outcomeColor(label = "") {
  if (/critical miss/i.test(label) || /^miss/i.test(label)) return COLORS.miss;
  if (/critical/i.test(label)) return COLORS.crit;
  if (/brutal/i.test(label)) return COLORS.brutal;
  if (/heavy/i.test(label)) return COLORS.heavy;
  return COLORS.hit;
}

async function onCard(message) {
  if (!setting("floatingText") || seen.has(message.id) || message.timestamp < Date.now() - 10000) return;
  if (message.system?.messageType !== "roll") return;
  seen.add(message.id);
  await afterDice(message);   // results show once the dice have landed, not before
  const speaker = canvas.tokens?.get(message.speaker?.token) ?? tokensOf(game.actors.get(message.speaker?.actor))[0];
  const total = message.winningRoll?.total ?? message.system?.coreRoll?.total;
  if (speaker && total != null && message.system.actionType) float(speaker, `⚀ ${total}`, COLORS.roll, { size: 24, anchor: "BOTTOM" });
  const item = speaker?.actor?.items?.get(message.system.itemId);
  if (speaker && item?.system?.isReaction) float(speaker, t("ReactionUsed"), COLORS.reaction, { size: 22, delay: 300 });
  const targets = Object.values(message.targets ?? {});
  for (const target of targets) {
    const label = target.attackOutcome?.label;
    const tk = canvas.tokens?.get(target.tokenId ?? target.token?.id) ?? tokensOf(target.actor ?? fromUuidSync(target.actorUuid ?? ""))[0];
    if (label && tk) float(tk, label, outcomeColor(label), { delay: 500 });
  }
}

const hpCache = new Map();

function onActor(actor, changes, options, userId) {
  if (!setting("floatingText")) return;
  const hp = actor.system?.resources?.health?.value;
  const before = hpCache.get(actor.uuid);
  hpCache.set(actor.uuid, hp);
  if (userId === game.user.id || !foundry.utils.hasProperty(changes, "system.resources.health")) return;
  const diff = options.hpChange ?? (before != null && hp != null ? hp - before : 0);
  if (!diff) return;
  for (const tk of tokensOf(actor)) float(tk, diff > 0 ? `+${diff}` : `${diff}`, diff > 0 ? COLORS.heal : COLORS.damage, { size: 32, anchor: "BOTTOM" });
}

function statusName(effect) {
  const id = [...(effect.statuses ?? [])][0];
  if (!id) return null;
  const cfg = CONFIG.statusEffects.find(s => s.id === id);
  return game.i18n.localize(cfg?.name ?? cfg?.label ?? effect.name ?? id);
}

function onEffect(effect, gained) {
  if (!setting("floatingText")) return;
  const actor = effect.parent?.documentName === "Actor" ? effect.parent : null;
  const name = actor && statusName(effect);
  if (!name) return;
  for (const tk of tokensOf(actor)) float(tk, `${gained ? "+" : "−"} ${name}`, gained ? COLORS.gain : COLORS.lose, { size: 22, delay: 700 });
}

export function initFloat() {
  Hooks.on("renderChatMessageHTML", onCard);
  Hooks.on("updateActor", onActor);
  Hooks.on("createActiveEffect", e => onEffect(e, true));
  Hooks.on("deleteActiveEffect", e => onEffect(e, false));
  Hooks.on("canvasReady", () => {
    for (const tk of canvas.tokens.placeables) if (tk.actor) hpCache.set(tk.actor.uuid, tk.actor.system?.resources?.health?.value);
  });
}
