/**
 * Reaction prompts. The active GM's client watches for triggers (attack cards, spells, damage,
 * movement), asks the rules layer who can react, and sends each reactor's owner a prompt. The owner
 * (or the GM, for NPCs and offline players) clicks Use to roll the Reaction with dc20rpg's own dialog,
 * which spends its AP as usual.
 */
import { MODULE_ID, SOCKET, log, t } from "../constants.mjs";
import { KNOWN_TRIGGERS, parseTrigger, findReactions, leftMeleeRange, spacesBetween, meleeReach, damageCategory } from "../rules/index.mjs";
import { setting } from "./settings.mjs";
import * as dc20 from "./dc20.mjs";

const seenCards = new Set();
const lastPos = new Map();   // token id -> {x, y}

export function initReactions() {
  game.socket.on(SOCKET, data => {
    if (data?.type === "reactionPrompt" && data.userId === game.user.id) showPrompt(data.prompt);
  });

  Hooks.on("renderChatMessageHTML", message => {
    if (!isActiveGM() || !setting("reactionPrompts") || !inCombat()) return;
    if (seenCards.has(message.id) || message.timestamp < Date.now() - 15000) return;
    if (message.system?.messageType !== "roll") return;
    seenCards.add(message.id);
    reactToCard(message);
  });

  Hooks.on("canvasReady", rememberPositions);
  if (canvas?.ready) rememberPositions();
  Hooks.on("createToken", doc => lastPos.set(doc.id, { x: doc.x, y: doc.y }));
  Hooks.on("updateToken", (doc, changes) => {
    if (!("x" in changes || "y" in changes)) return;
    const before = lastPos.get(doc.id);
    lastPos.set(doc.id, { x: doc.x, y: doc.y });
    if (before && isActiveGM() && setting("reactionPrompts") && inCombat()) reactToMove(doc, before);
  });
}

const isActiveGM = () => game.users.activeGM?.isSelf;
const inCombat = () => !!game.combat?.started;
function rememberPositions() { lastPos.clear(); for (const t of canvas.tokens?.placeables ?? []) lastPos.set(t.id, { x: t.document.x, y: t.document.y }); }

// ------------------------------------------------------------------ events

function reactToCard(message) {
  const source = sourceToken(message);
  if (!source) return;
  const targets = (message.system.targeted ?? []).map(id => canvas.tokens.get(id)).filter(Boolean);
  const item = source.actor?.items?.get(message.system.itemId);

  // A spell (MP Effect) being cast: Spell Duel.
  if (item && dc20.isMpEffect(item)) {
    run({ kind: "mpEffectCast", id: `${message.id}:cast`, sourceId: source.id, subjectIds: targets.map(t => t.id), apCost: Math.max(1, dc20.apCostOf(item)) },
      { itemName: item.name, sourceName: source.name });
  }
  if (!dc20.isTargetedRollCard(message) || dc20.actionTypeOf(message) !== "attack") return;

  const defense = dc20.defenseOf(message);
  run({ kind: "targetedByAttack", id: `${message.id}:targeted`, sourceId: source.id, subjectIds: targets.map(t => t.id), defense },
    { itemName: message.system.name, sourceName: source.name });

  // Targets the card says were Hit.
  const hitIds = Object.values(message.targets).filter(x => x.attackOutcome?.type === "success")
    .map(x => targets.find(tk => tk.actor === x.actor)?.id).filter(Boolean);
  if (hitIds.length) run({ kind: "hitByAttack", id: `${message.id}:hit`, sourceId: source.id, subjectIds: hitIds, defense },
    { itemName: message.system.name, sourceName: source.name });
}

/** Called by auto-apply after it applies damage. */
export function reactToDamage(message, targetHash, { actor, type, category }) {
  if (!isActiveGM() || !setting("reactionPrompts") || !inCombat()) return;
  const token = canvas.tokens.placeables.find(tk => tk.actor === actor || tk.actor?.targetHash === targetHash);
  const source = sourceToken(message);
  if (!token) return;
  run({ kind: "takesDamage", id: `${message.id}:dmg:${token.id}:${type}`, sourceId: source?.id, subjectIds: [token.id],
    damageTypes: [type].filter(Boolean), damageCategories: [category ?? damageCategory(type)].filter(Boolean) },
  { itemName: message.system.name, sourceName: source?.name ?? "" });
}

function reactToMove(doc, before) {
  const mover = doc.object;
  if (!mover) return;
  const moverBefore = { ...box(mover), x: before.x / canvas.grid.size, y: before.y / canvas.grid.size };
  const moverAfter = box(mover);
  const left = new Set();
  for (const other of combatTokens()) {
    if (other.id === mover.id) continue;
    const reach = meleeReach(dc20.reachBonusOf(other.actor));
    if (leftMeleeRange(spacesBetween(box(other), moverBefore), spacesBetween(box(other), moverAfter), reach)) left.add(other.id);
  }
  if (!left.size) return;
  run({ kind: "leavesMelee", id: `move:${doc.id}:${Date.now()}`, sourceId: mover.id, subjectIds: [] },
    { sourceName: mover.name, leftMeleeOf: left });
}

// ------------------------------------------------------------------ candidates and prompts

const box = tk => ({ x: tk.document.x / canvas.grid.size, y: tk.document.y / canvas.grid.size, w: tk.document.width, h: tk.document.height });

function combatTokens() {
  const ids = new Set((game.combat?.combatants ?? []).map(c => c.tokenId));
  return (canvas.tokens?.placeables ?? []).filter(tk => tk.actor && ids.has(tk.id));
}

function sourceToken(message) {
  return canvas.tokens?.get(message.speaker.token) ?? canvas.tokens?.placeables.find(tk => tk.actor?.id === message.speaker.actor);
}

function hostile(a, b) {
  const da = a.document.disposition, db = b.document.disposition;
  return da !== db && da !== CONST.TOKEN_DISPOSITIONS.NEUTRAL && db !== CONST.TOKEN_DISPOSITIONS.NEUTRAL;
}

function canSee(a, b) {
  if (a.id === b.id) return true;
  if (b.actor?.statuses?.has("invisible") || b.actor?.statuses?.has("hidden") || b.document.hidden) return false;
  if (a.actor?.statuses?.has("blinded")) return false;
  try {
    return !CONFIG.Canvas.polygonBackends.sight.testCollision(a.center, b.center, { type: "sight", mode: "any" });
  } catch { return true; }
}

function triggerFor({ item, key, text }) {
  const known = KNOWN_TRIGGERS[key];
  const trigger = known ? { kind: known.kind, who: known.who, ...(known.range ? { range: known.range } : {}) } : parseTrigger(text);
  if (!trigger) return null;
  // "within range" without a number means the item's own range.
  if (trigger.range == null && /within range/i.test(text)) {
    const r = item.system?.range ?? {};
    trigger.range = Number(r.normal) || Number(r.melee) || 1;
  }
  const cost = known ? (known.cost === "matchCaster" ? "matchCaster" : known.cost) : Math.max(1, dc20.apCostOf(item));
  return { itemId: item.id, name: item.name, trigger, cost };
}

function candidates(ctx) {
  const tokens = combatTokens();
  const byId = new Map(tokens.map(tk => [tk.id, tk]));
  return tokens.map(tk => {
    const reactions = dc20.reactionItems(tk.actor).map(triggerFor).filter(Boolean);
    if (!reactions.length) return null;
    return {
      id: tk.id, ap: dc20.apOf(tk.actor), rp: dc20.rpOf(tk.actor), isMonster: dc20.isMonster(tk.actor),
      conditions: Object.keys(dc20.conditionsOf(tk.actor)), reactions,
      hostileTo: id => byId.has(id) ? hostile(tk, byId.get(id)) : false,
      canSee: id => byId.has(id) ? canSee(tk, byId.get(id)) : false,
      distanceTo: id => byId.has(id) ? spacesBetween(box(tk), box(byId.get(id))) : Infinity,
      leftMeleeOf: ctx.leftMeleeOf?.has(tk.id) ?? false
    };
  }).filter(Boolean);
}

function run(event, ctx) {
  const found = findReactions(event, candidates(ctx));
  if (found.length) log(`reactions for ${event.kind}:`, found.map(f => `${canvas.tokens.get(f.reactorId)?.name}: ${f.name}`).join(", "));
  for (const f of found) {
    const reactor = canvas.tokens.get(f.reactorId);
    if (!reactor) continue;
    // Who to point the Reaction at: the attacker / mover / caster for attacks back, else the one helped.
    const aimAt = ["leavesMelee", "mpEffectCast"].includes(event.kind) ? event.sourceId : (f.subjectId ?? event.sourceId);
    send(recipientFor(reactor.actor), {
      actorUuid: reactor.actor.uuid, tokenId: reactor.id, itemId: f.itemId, itemName: f.name,
      reactorName: reactor.name, aimAt, pay: f.pay, kind: event.kind,
      sourceName: ctx.sourceName ?? "", subjectName: f.subjectId ? canvas.tokens.get(f.subjectId)?.name ?? "" : "",
      actionName: ctx.itemName ?? "", timeout: setting("reactionTimeout")
    });
  }
}

/** The owning player if they're online, otherwise the active GM. */
function recipientFor(actor) {
  const player = game.users.find(u => u.active && !u.isGM && actor.testUserPermission(u, "OWNER"));
  return (player ?? game.users.activeGM ?? game.user).id;
}

function send(userId, prompt) {
  if (userId === game.user.id) return showPrompt(prompt);
  game.socket.emit(SOCKET, { type: "reactionPrompt", userId, prompt });
}

// ------------------------------------------------------------------ the prompt itself

async function showPrompt(p) {
  const actor = fromUuidSync(p.actorUuid);
  const item = actor?.items?.get(p.itemId);
  if (!item) return;
  const why = t(`Trigger.${p.kind}`, { source: p.sourceName, subject: p.subjectName, action: p.actionName });
  const cost = p.pay.rp ? t("CostRP", { ap: p.pay.ap, rp: p.pay.rp }) : t("CostAP", { ap: p.pay.ap });
  const content = `<div class="dc20ca-prompt"><img src="${item.img}" width="40" height="40">
    <p><strong>${p.reactorName}</strong>: ${why}</p><p>${t("UseReaction", { name: item.name })} <em>(${cost})</em></p></div>`;

  const DialogV2 = foundry.applications.api.DialogV2;
  let dialog;
  const timer = p.timeout > 0 ? setTimeout(() => dialog?.close(), p.timeout * 1000) : null;
  const choice = await DialogV2.wait({
    window: { title: t("ReactionTitle", { name: item.name }), icon: "fa-solid fa-bolt" },
    position: { width: 380 },
    content,
    buttons: [
      { action: "use", label: t("Use"), icon: "fa-solid fa-check", default: true },
      { action: "skip", label: t("Skip"), icon: "fa-solid fa-xmark" }
    ],
    rejectClose: false,
    render: (_event, app) => { dialog = app; }
  }).catch(() => null);
  if (timer) clearTimeout(timer);
  if (choice !== "use") return;

  // Point the Reaction at the right token, then roll it with dc20rpg's own dialog.
  const aim = canvas.tokens?.get(p.aimAt);
  if (aim) canvas.tokens.setTargets?.([aim.id]) ?? game.user.updateTokenTargets?.([aim.id]);
  const token = canvas.tokens?.get(p.tokenId);
  token?.control({ releaseOthers: true });
  await item.roll();
}
