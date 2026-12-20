/**
 * Reaction prompts. Triggers are spotted from attack cards, spells, damage and movement; the rules
 * layer says who can react; each reactor's owner gets a prompt (the GM for NPCs and offline players).
 * Use targets the right token and rolls the Reaction with dc20rpg's own dialog, which spends the AP.
 *
 * Movement waits for Opportunity Attacks: a move that would leave an enemy's Melee Range is held
 * while the prompts are open, so the attack is made while the mover is still in reach, then the move
 * finishes.
 */
import { SOCKET, log, t } from "../constants.mjs";
import { KNOWN_TRIGGERS, parseTrigger, findReactions, leftMeleeRange, spacesBetween, meleeReach, damageCategory } from "../rules/index.mjs";
import { setting } from "./settings.mjs";
import * as dc20 from "./dc20.mjs";

const seenCards = new Set();
const waiting = new Map();   // request / prompt id -> resolve
const gates = new Map();     // message id -> Promise<{duel:boolean, used:boolean}>

/**
 * Auto-apply waits on this before applying a card: it resolves once every Reaction prompt the card
 * started (Spell Duel, Parry, Protect...) is answered. duel: a Spell Duel was used; used: any was.
 */
export const reactionGateFor = messageId => gates.get(messageId) ?? null;

export function initReactions() {
  game.socket.on(SOCKET, onSocket);

  Hooks.on("renderChatMessageHTML", message => {
    if (!isActiveGM() || !setting("reactionPrompts") || !inCombat()) return;
    if (seenCards.has(message.id) || message.timestamp < Date.now() - 15000) return;
    if (message.system?.messageType !== "roll") return;
    seenCards.add(message.id);
    reactToCard(message);
  });

  // Runs on the client that moves the token.
  Hooks.on("preUpdateToken", (doc, changes, options) => {
    if (options.dc20caReacted || !("x" in changes || "y" in changes)) return;
    if (!setting("reactionPrompts") || !inCombat() || !doc.object) return;
    const move = moveEvent(doc, { x: doc.x, y: doc.y }, { x: changes.x ?? doc.x, y: changes.y ?? doc.y });
    if (!move || !findReactions(move.event, candidates(move.ctx)).length) return;
    holdMove(doc, changes, move);
    return false;
  });
}

const isActiveGM = () => !!game.users.activeGM?.isSelf;
const inCombat = () => !!game.combat?.started;

function onSocket(data) {
  if (!data?.type) return;
  if (data.type === "reactionPrompt" && data.userId === game.user.id) {
    showPrompt(data.prompt).then(result => game.socket.emit(SOCKET, { type: "reactionResult", id: data.prompt.id, result }));
  } else if (data.type === "reactionResult" || data.type === "moveReactionsDone") {
    waiting.get(data.id)?.(data.result);
  } else if (data.type === "moveReactions" && isActiveGM()) {
    runAndWait(data.event, { ...data.ctx, leftMeleeOf: new Set(data.ctx.leftMeleeOf) })
      .then(() => game.socket.emit(SOCKET, { type: "moveReactionsDone", id: data.id }));
  }
}

/** Resolves with the reply, or with `fallback` after `ms`. */
function waitFor(id, ms, fallback) {
  return new Promise(resolve => {
    const timer = setTimeout(() => { waiting.delete(id); resolve(fallback); }, ms);
    waiting.set(id, value => { clearTimeout(timer); waiting.delete(id); resolve(value); });
  });
}

const promptWait = () => (setting("reactionTimeout") > 0 ? setting("reactionTimeout") * 1000 : 300000) + 120000;

// ------------------------------------------------------------------ movement

/** The Opportunity Attack event for a move, or null if it leaves nobody's reach. */
function moveEvent(doc, before, after) {
  const mover = doc.object;
  const at = p => ({ ...box(mover), x: p.x / canvas.grid.size, y: p.y / canvas.grid.size });
  const from = at(before), to = at(after);
  const left = [];
  for (const other of combatTokens()) {
    if (other.id === mover.id) continue;
    const reach = meleeReach(dc20.reachBonusOf(other.actor));
    if (leftMeleeRange(spacesBetween(box(other), from), spacesBetween(box(other), to), reach)) left.push(other.id);
  }
  if (!left.length) return null;
  return {
    event: { kind: "leavesMelee", id: `move:${doc.id}:${foundry.utils.randomID()}`, sourceId: mover.id, subjectIds: [] },
    ctx: { sourceName: mover.name, leftMeleeOf: new Set(left) }
  };
}

async function holdMove(doc, changes, move) {
  ui.notifications.info(t("MoveHeld", { name: doc.name }));
  const ctx = { ...move.ctx, leftMeleeOf: [...move.ctx.leftMeleeOf] };
  if (isActiveGM()) await runAndWait(move.event, move.ctx);
  else if (game.users.activeGM) {
    const id = foundry.utils.randomID();
    game.socket.emit(SOCKET, { type: "moveReactions", id, event: move.event, ctx });
    await waitFor(id, promptWait() + 60000);
  }
  const resume = Object.fromEntries(Object.entries(changes).filter(([k]) => !k.startsWith("_")));
  await doc.update(resume, { dc20caReacted: true });
}

// ------------------------------------------------------------------ other events

function reactToCard(message) {
  const source = sourceToken(message);
  if (!source) return;
  const targets = (message.system.targeted ?? []).map(id => canvas.tokens.get(id)).filter(Boolean);
  const item = source.actor?.items?.get(message.system.itemId);
  const ctx = { itemName: message.system.name, sourceName: source.name };
  const waits = [];   // [kind, Promise<results[]>]
  const ask = (event) => { if (findReactions(event, candidates(ctx)).length) waits.push([event.kind, runAndWait(event, ctx)]); };

  // A spell (MP Effect) being cast: Spell Duel. dc20rpg's duel popup asks for these numbers.
  if (item && dc20.isMpEffect(item)) {
    ctx.duel = { check: message.winningRoll?.total ?? message.system.coreRoll?.total ?? "",
      mana: Number(item.system?.costs?.resources?.mana) || 0, ap: Math.max(1, dc20.apCostOf(item)) };
    ask({ kind: "mpEffectCast", id: `${message.id}:cast`, sourceId: source.id, subjectIds: targets.map(x => x.id), apCost: ctx.duel.ap });
  }
  if (dc20.isTargetedRollCard(message) && dc20.actionTypeOf(message) === "attack") {
    const defense = dc20.defenseOf(message);
    ask({ kind: "targetedByAttack", id: `${message.id}:targeted`, sourceId: source.id, subjectIds: targets.map(x => x.id), defense });
    const hitIds = Object.values(message.targets).filter(x => x.attackOutcome?.type === "success")
      .map(x => targets.find(tk => tk.actor === x.actor)?.id).filter(Boolean);
    if (hitIds.length) ask({ kind: "hitByAttack", id: `${message.id}:hit`, sourceId: source.id, subjectIds: hitIds, defense });
  }
  if (!waits.length) return;

  // The card's results wait for the answers (see auto-apply).
  gates.set(message.id, Promise.all(waits.map(([kind, p]) => p.then(results => ({ kind, used: results.some(r => r?.used) }))))
    .then(all => ({ duel: all.some(a => a.kind === "mpEffectCast" && a.used), used: all.some(a => a.used) })));
  setTimeout(() => gates.delete(message.id), 600000);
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

// ------------------------------------------------------------------ candidates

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
  const cost = known ? known.cost : Math.max(1, dc20.apCostOf(item));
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

// ------------------------------------------------------------------ prompting

function promptsFor(event, ctx) {
  const found = findReactions(event, candidates(ctx));
  if (found.length) log(`reactions for ${event.kind}:`, found.map(f => `${canvas.tokens.get(f.reactorId)?.name}: ${f.name}`).join(", "));
  return found.map(f => {
    const reactor = canvas.tokens.get(f.reactorId);
    if (!reactor) return null;
    // Point attacks back at the mover or caster; protective Reactions at the one being helped.
    const aimAt = ["leavesMelee", "mpEffectCast"].includes(event.kind) ? event.sourceId : (f.subjectId ?? event.sourceId);
    return {
      userId: recipientFor(reactor.actor),
      prompt: {
        id: foundry.utils.randomID(), actorUuid: reactor.actor.uuid, tokenId: reactor.id, itemId: f.itemId,
        reactorName: reactor.name, aimAt, pay: f.pay, kind: event.kind,
        sourceName: ctx.sourceName ?? "", subjectName: f.subjectId ? canvas.tokens.get(f.subjectId)?.name ?? "" : "",
        actionName: ctx.itemName ?? "", timeout: setting("reactionTimeout"), duel: ctx.duel ?? null
      }
    };
  }).filter(Boolean);
}

/** Send prompts and don't wait (the roll has already happened). */
function run(event, ctx) {
  for (const { userId, prompt } of promptsFor(event, ctx)) {
    if (userId === game.user.id) showPrompt(prompt);
    else game.socket.emit(SOCKET, { type: "reactionPrompt", userId, prompt });
  }
}

/** Send prompts and wait until every one is answered and any Reaction used has been rolled. */
async function runAndWait(event, ctx) {
  return Promise.all(promptsFor(event, ctx).map(({ userId, prompt }) => {
    if (userId === game.user.id) return showPrompt(prompt);
    game.socket.emit(SOCKET, { type: "reactionPrompt", userId, prompt });
    return waitFor(prompt.id, promptWait(), { used: false, timedOut: true });
  }));
}

/** The owning player if they're online, otherwise the active GM. */
function recipientFor(actor) {
  const player = game.users.find(u => u.active && !u.isGM && actor.testUserPermission(u, "OWNER"));
  return (player ?? game.users.activeGM ?? game.user).id;
}

let openPrompts = 0;

/** Shows the prompt; resolves with {used} once it's answered and, if used, rolled. */
async function showPrompt(p) {
  const actor = fromUuidSync(p.actorUuid);
  const item = actor?.items?.get(p.itemId);
  if (!item) return { used: false };
  const why = t(`Trigger.${p.kind}`, { source: p.sourceName, subject: p.subjectName, action: p.actionName });
  const cost = p.pay.rp ? t("CostRP", { ap: p.pay.ap, rp: p.pay.rp }) : t("CostAP", { ap: p.pay.ap });
  const esc = s => foundry.utils.escapeHTML?.(s) ?? s;

  // An Opportunity Attack is a Melee Martial Attack: let them pick which attack to roll.
  const attacks = p.kind === "leavesMelee" ? dc20.meleeAttackOptions(actor) : [];
  const picker = attacks.length ? `<label class="dc20ca-attack">${t("AttackWith")}
    <select name="attack">${attacks.map(a => `<option value="${a.id}">${esc(a.name)}</option>`).join("")}</select></label>` : "";
  const content = `<div class="dc20ca-prompt"><img src="${item.img}" width="40" height="40">
    <p><strong>${esc(p.reactorName)}</strong>: ${esc(why)}</p><p>${esc(t("UseReaction", { name: item.name }))} <em>(${cost})</em></p></div>${picker}`;

  let dialog;
  const timer = p.timeout > 0 ? setTimeout(() => dialog?.close(), p.timeout * 1000) : null;
  const offset = openPrompts++ * 30;
  const choice = await foundry.applications.api.DialogV2.wait({
    window: { title: t("ReactionTitle", { name: item.name }), icon: "fa-solid fa-bolt" },
    position: { width: 400, top: 120 + offset, left: Math.max(20, (window.innerWidth - 400) / 2 + offset) },
    content,
    buttons: [
      { action: "use", label: t("Use"), icon: "fa-solid fa-check", default: true,
        callback: (_e, button) => ({ use: true, attack: button.form?.elements?.attack?.value }) },
      { action: "skip", label: t("Skip"), icon: "fa-solid fa-xmark" }
    ],
    rejectClose: false,
    render: (_event, app) => { dialog = app; }
  }).catch(() => null).finally(() => { openPrompts = Math.max(0, openPrompts - 1); });
  if (timer) clearTimeout(timer);
  if (!choice?.use) return { used: false };

  // Point the Reaction at the right token, then roll it with dc20rpg's own dialog (which spends the AP).
  const aim = canvas.tokens?.get(p.aimAt);
  if (aim) canvas.tokens.setTargets?.([aim.id]) ?? game.user.updateTokenTargets?.([aim.id]);
  canvas.tokens?.get(p.tokenId)?.control({ releaseOthers: true });
  const toRoll = (choice.attack && actor.items.get(choice.attack)) || item;
  if (p.kind === "mpEffectCast" && p.duel) prefillSpellDuel(p.duel);
  // Only counts as used if its card was posted (closing the dialog or popup cancels it).
  return { used: await rollAndWait(toRoll) };
}

/**
 * dc20rpg's Spell Duel asks for 4 numbers in a popup: the caster's Spell Check, the caster's mana,
 * your mana and the AP cost. Fill in what the card already says and leave "your mana" to the player.
 */
function prefillSpellDuel(duel) {
  const id = Hooks.once("renderSimplePopup", (app, element) => {
    const root = element instanceof HTMLElement ? element : app.element;
    const inputs = [...(root?.querySelectorAll("input[type=text], input:not([type])") ?? [])];
    if (inputs.length !== 4) return;
    [duel.check, duel.mana, null, duel.ap].forEach((v, i) => { if (v != null && v !== "") inputs[i].value = String(v); });
    inputs[2].focus();
  });
  setTimeout(() => Hooks.off("renderSimplePopup", id), 30000);
}

/** Opens dc20rpg's roll dialog; resolves true once that item's card is posted, false if it was closed. */
function rollAndWait(item) {
  return new Promise(resolve => {
    let done = false;
    const finish = (rolled = false) => {
      if (done) return; done = true;
      Hooks.off("createChatMessage", onCard); Hooks.off("closeRollDialog", onClose); Hooks.off("closeSimplePopup", onClose);
      resolve(rolled);
    };
    const onCard = m => { if (m.system?.itemId === item.id) finish(true); };
    // Closed without rolling (or a popup closed and no roll dialog followed it).
    const rollDialogOpen = () => [...foundry.applications.instances.values()].some(a => a.constructor.name === "RollDialog");
    const onClose = () => setTimeout(() => { if (!rollDialogOpen()) finish(); }, 1500);
    Hooks.on("createChatMessage", onCard);
    Hooks.on("closeRollDialog", onClose);
    Hooks.on("closeSimplePopup", onClose);
    setTimeout(finish, 180000);
    item.roll();
  });
}
