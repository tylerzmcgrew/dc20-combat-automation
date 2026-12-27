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
import { hideBadges } from "./targeting.mjs";
import { afterDice } from "./compat.mjs";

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
    const type = message.system?.messageType;
    if (type !== "roll" && type !== "description") return;
    seenCards.add(message.id);
    // Cards without a roll only matter for the Object Action, which provokes Opportunity Attacks.
    if (type === "description") {
      const source = sourceToken(message);
      const item = source?.actor?.items?.get(message.system.itemId);
      if (item && dc20.isObjectAction(item)) provoke(source, "object");
      return;
    }
    reactToCard(message);
  });

  // Drawing a Weapon or Spell Focus, picking an item up: Opportunity Attack triggers.
  Hooks.on("updateItem", (item, changes) => {
    if (foundry.utils.getProperty(changes, "system.statuses.equipped") !== true || !dc20.isWeaponOrFocus(item)) return;
    // Two items taken out together (a weapon set) are one draw.
    const last = drew.get(item.parent?.uuid) ?? 0;
    drew.set(item.parent?.uuid, Date.now());
    if (Date.now() - last < 2000) return;
    provoke(provokerToken(item.parent), "draw");
  });
  Hooks.on("createItem", (item, options, userId) => {
    const actor = item.parent;
    if (!(actor instanceof Actor) || !dc20.isPhysicalItem(item) || game.users.get(userId)?.isGM) return;
    if (game.combat?.combatant?.actor !== actor) return;   // only on its own turn: picking up, not being handed loot
    provoke(provokerToken(actor), "pickup");
  });
  Hooks.on("renderChatMessageHTML", (message, html) => { if (heldCards.size) markHeld(html, message); });

  // Runs on the client that moves the token. Foundry's own "refuse this move" hook, so its movement
  // state stays clean; the move is made again once the Opportunity Attacks are done.
  Hooks.on("preMoveToken", (doc, movement, options) => {
    if (options.dc20caReacted || !setting("reactionPrompts") || !inCombat() || !doc.object) return;
    const to = movement.destination ?? {};
    const move = moveEvent(doc, { x: doc._source.x, y: doc._source.y }, { x: to.x ?? doc._source.x, y: to.y ?? doc._source.y });
    if (!move || !findReactions(move.event, candidates(move.ctx)).length) return;
    refundMovePoints(doc, movement);
    holdMove(doc, { x: to.x, y: to.y, elevation: to.elevation ?? doc._source.elevation }, move);
    return false;
  });
}

/** DC20 charges Move Points before this hook runs; give them back, since the move is made again later. */
function refundMovePoints(doc, movement) {
  if (!doc.shouldSubtractMovePoints?.() || !doc.actor) return;
  const cost = Number(movement.passed?.cost) || 0;
  if (!cost) return;
  doc.movementCostHistory?.pop?.();
  doc.actor.update({ "system.movePoints": (Number(doc.actor.system.movePoints) || 0) + cost });
}

const isActiveGM = () => !!game.users.activeGM?.isSelf;
const inCombat = () => !!game.combat?.started;

function onSocket(data) {
  if (!data?.type) return;
  if (data.type === "reactionPrompt" && data.userId === game.user.id) {
    showPrompt(data.prompt).then(result => game.socket.emit(SOCKET, { type: "reactionResult", id: data.prompt.id, result }));
  } else if (data.type === "awaiting") {
    onAwaiting(data);
  } else if (data.type === "cardHold") {
    onCardHold(data);
  } else if (data.type === "skipReaction") {
    skipReaction(data.id);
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

/** Names of the creatures that would get an Opportunity Attack if this token moved to `to` (for the path preview). */
export function opportunityAttackers(doc, to) {
  if (!setting("reactionPrompts") || !inCombat() || !doc?.object) return [];
  const move = moveEvent(doc, { x: doc._source.x, y: doc._source.y }, to);
  if (!move) return [];
  const ids = new Set(findReactions(move.event, candidates(move.ctx)).map(f => f.reactorId));
  return [...ids].map(id => canvas.tokens.get(id)).filter(tk => tk?.visible).map(tk => tk.name);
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
  await doc.update(changes, { dc20caReacted: true });
}

// ------------------------------------------------------------------ other events

async function reactToCard(message) {
  // Hold the card's results straight away (auto-apply checks for this gate), then wait for the dice.
  let open;
  gates.set(message.id, new Promise(r => { open = r; }));
  setTimeout(() => gates.delete(message.id), 600000);
  const none = { duel: false, used: false };
  try { open(await askForCard(message) ?? none); } catch (err) { open(none); throw err; }
}

async function askForCard(message) {
  const source = sourceToken(message);
  if (!source) return null;
  const targets = (message.system.targeted ?? []).map(id => canvas.tokens.get(id)).filter(Boolean);
  const item = source.actor?.items?.get(message.system.itemId);
  const ctx = { itemName: message.system.name, sourceName: source.name };
  const waits = [];   // [kind, Promise<results[]>]
  let held = false;
  const ask = (event, hold = false) => {
    if (!findReactions(event, candidates(ctx)).length) return;
    // Blur the card for players first, then open the windows.
    if (hold && !held) { held = true; holdCard(message, true); }
    waits.push([event.kind, runAndWait(event, ctx)]);
  };

  // The Object Action provokes Opportunity Attacks (it doesn't hold anything up).
  if (item && dc20.isObjectAction(item)) provoke(source, "object");

  // A spell (MP Effect) being cast: Spell Duel. dc20rpg's duel popup asks for these numbers.
  if (item && dc20.isMpEffect(item)) {
    ctx.duel = { check: message.winningRoll?.total ?? message.system.coreRoll?.total ?? "",
      mana: Number(item.system?.costs?.resources?.mana) || 0, ap: Math.max(1, dc20.apCostOf(item)) };
    ask({ kind: "mpEffectCast", id: `${message.id}:cast`, sourceId: source.id, subjectIds: targets.map(x => x.id), apCost: ctx.duel.ap }, true);
  }
  const isAttack = dc20.isTargetedRollCard(message) && dc20.actionTypeOf(message) === "attack";
  const defense = isAttack ? dc20.defenseOf(message) : null;
  if (isAttack) ask({ kind: "targetedByAttack", id: `${message.id}:targeted`, sourceId: source.id, subjectIds: targets.map(x => x.id), defense }, true);

  // Parry, Brace, Spell Duel...: decided before the result is known (DC20's Defense Maneuvers tip), so these
  // windows open while the dice are still rolling, and the card's numbers stay blurred for players until answered.
  try {
    await Promise.all(waits.map(([, p]) => p));
    if (held) { held = false; holdCard(message, false); }
    await afterDice(message);
    // "Is hit by an Attack" (Protect...) needs the hit, so it comes after.
    if (isAttack) {
      const hitIds = Object.values(message.targets).filter(x => x.attackOutcome?.type === "success")
        .map(x => targets.find(tk => tk.actor === x.actor)?.id).filter(Boolean);
      if (hitIds.length) ask({ kind: "hitByAttack", id: `${message.id}:hit`, sourceId: source.id, subjectIds: hitIds, defense });
    }
    if (!waits.length) return null;

  // The card's results wait for the answers (see auto-apply).
    const all = await Promise.all(waits.map(([kind, p]) => p.then(results => ({ kind, used: results.some(r => r?.used) }))));
    return { duel: all.some(a => a.kind === "mpEffectCast" && a.used), used: all.some(a => a.used) };
  } finally {
    if (held) holdCard(message, false);
  }
}

// ------------------------------------------------------------------ held cards

/** Blur a card's numbers for players (not the GM or whoever rolled it) while Reactions to it are decided. */
function holdCard(message, on) {
  const data = { type: "cardHold", id: message.id, on };
  game.socket.emit(SOCKET, data);
  onCardHold(data);
}

const heldCards = new Set();
function onCardHold({ id, on }) {
  if (on) heldCards.add(id); else heldCards.delete(id);
  document.querySelectorAll(`.chat-message[data-message-id="${id}"]`).forEach(el => markHeld(el, game.messages.get(id)));
}

function markHeld(el, message) {
  const hide = heldCards.has(message?.id) && !game.user.isGM && message?.author?.id !== game.user.id;
  el.classList.toggle("dc20ca-held", hide);
}

// ------------------------------------------------------------------ other things that provoke

/**
 * Opportunity Attack's other Triggers: a creature in your Melee Range draws a Weapon or Spell Focus,
 * picks an item up, or takes the Object Action. Prompts everyone it's in reach of; nothing waits.
 */
function provoke(token, why) {
  if (!isActiveGM() || !setting("reactionPrompts") || !inCombat() || !token) return;
  const near = combatTokens().filter(o => o.id !== token.id
    && spacesBetween(box(o), box(token)) <= meleeReach(dc20.reachBonusOf(o.actor))).map(o => o.id);
  if (!near.length) return;
  const event = { kind: "leavesMelee", id: `provoke:${token.id}:${foundry.utils.randomID()}`, sourceId: token.id, subjectIds: [] };
  run(event, { sourceName: token.name, leftMeleeOf: new Set(near), provoke: why });
}

const drew = new Map();   // actor uuid -> when it last drew something

function provokerToken(actor) {
  const combat = game.combat;
  const c = combat?.combatants.find(cb => cb.actor === actor || cb.actorId === actor?.id);
  return c?.token?.object ?? actor?.getActiveTokens?.()[0] ?? null;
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

/**
 * One prompt per reacting creature, DAS style: one button per thing it can do (each melee attack for an
 * Opportunity Attack, each Reaction otherwise) and "Do not react".
 */
function promptsFor(event, ctx) {
  const found = findReactions(event, candidates(ctx));
  if (found.length) log(`reactions for ${event.kind}:`, found.map(f => `${canvas.tokens.get(f.reactorId)?.name}: ${f.name}`).join(", "));
  const byReactor = new Map();
  for (const f of found) {
    const reactor = canvas.tokens.get(f.reactorId);
    if (!reactor) continue;
    // Point attacks back at the mover or caster; protective Reactions at the one being helped.
    const aimAt = ["leavesMelee", "mpEffectCast"].includes(event.kind) ? event.sourceId : (f.subjectId ?? event.sourceId);
    const cost = f.pay.rp ? t("CostRP", { ap: f.pay.ap, rp: f.pay.rp }) : t("CostAP", { ap: f.pay.ap });
    let entry = byReactor.get(reactor.id);
    if (!entry) {
      entry = { userId: recipientFor(reactor.actor), prompt: {
        id: foundry.utils.randomID(), actorUuid: reactor.actor.uuid, tokenId: reactor.id, reactorName: reactor.name,
        kind: event.kind, sourceName: ctx.sourceName ?? "", actionName: ctx.itemName ?? "",
        subjectName: f.subjectId ? canvas.tokens.get(f.subjectId)?.name ?? "" : "", subjectIsSelf: f.subjectId === reactor.id,
        timeout: setting("reactionTimeout"), duel: ctx.duel ?? null, provoke: ctx.provoke ?? null, options: [] } };
      byReactor.set(reactor.id, entry);
    }
    const attacks = event.kind === "leavesMelee" ? dc20.meleeAttackOptions(reactor.actor) : [];
    if (attacks.length) for (const a of attacks) entry.prompt.options.push({ itemId: a.id, name: a.name, cost, aimAt, quick: true });
    else entry.prompt.options.push({ itemId: f.itemId, name: f.name, cost, aimAt, quick: event.kind !== "mpEffectCast" });
  }
  return [...byReactor.values()];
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

// Windows on this computer open one after another, like DAS: a new one waits for the one before it.
let line = Promise.resolve();

/** Shows the prompt; resolves with {used} once it's answered and, if used, rolled. */
function showPrompt(p) {
  const run = line.then(() => askReaction(p));
  line = run.catch(() => {});
  return run;
}

function triggerText(p) {
  const you = t("You");
  const subject = p.subjectIsSelf ? you : p.subjectName;
  const key = p.provoke ? `provoke.${p.provoke}`
    : p.subjectIsSelf && ["targetedByAttack", "hitByAttack"].includes(p.kind) ? `${p.kind}You` : p.kind;
  return t(`Trigger.${key}`, { source: p.sourceName, subject, action: p.actionName });
}

const openWindows = new Map();   // prompt id -> its window, so the GM can skip it
const skipped = new Set();

/** The GM skipped this prompt: close its window (or never open it) as "Do not react". */
function skipReaction(id) {
  skipped.add(id);
  openWindows.get(id)?.close();
}

async function askReaction(p) {
  const actor = fromUuidSync(p.actorUuid);
  if (!actor || !p.options?.length || skipped.has(p.id)) return { used: false };
  const esc = s => foundry.utils.escapeHTML?.(s) ?? s;
  const seconds = Number(p.timeout) || 0;
  awaiting(p, true);
  hideBadges();
  const buttons = p.options.map((o, i) => ({
    action: `use${i}`, icon: "fa-solid fa-bolt", default: i === 0,
    label: `${o.name} (${o.cost})`
  }));
  buttons.push({ action: "none", label: t("DoNotReact") });
  const options = await Promise.all(p.options.map((o, i) => optionHTML(actor, o, i)));
  let withOptions = null;   // index of the option whose "Roll window" button was used
  const bar = seconds > 0 ? `<div class="dc20ca-countdown" data-level="high"><div class="track"><div class="bar"></div></div>
    <span class="label">${t("ResolvesIn", { n: seconds })}</span></div>` : "";
  let timer = null;
  const choice = await foundry.applications.api.DialogV2.wait({
    window: { title: t("ReactionTitle", { name: p.reactorName }), icon: "fa-solid fa-bolt" },
    classes: ["dc20ca-reaction"],
    position: { width: 520 },
    content: `<p>${esc(triggerText(p))} ${t("React")}</p><div class="dc20ca-options">${options.join("")}</div>${bar}`,
    buttons,
    rejectClose: false,
    render: (_event, app) => {
      openWindows.set(p.id, app);
      // "Roll window": use this option through DC20's roll window (extra AP for ADV, Maneuvers, SP enhancements).
      app.element.querySelectorAll("[data-with-options]").forEach(b => b.addEventListener("click", ev => {
        ev.preventDefault(); ev.stopPropagation();
        withOptions = Number(b.dataset.withOptions);
        app.close();
      }));
      if (!(seconds > 0)) return;
      let left = seconds;
      const root = app.element.querySelector(".dc20ca-countdown");
      const paint = () => {
        const ratio = Math.max(0, left) / seconds;
        root.querySelector(".bar").style.transform = `scaleX(${ratio})`;
        root.dataset.level = ratio > 0.6 ? "high" : ratio > 0.3 ? "mid" : "low";
        root.querySelector(".label").textContent = t("ResolvesIn", { n: Math.max(0, left) });
      };
      requestAnimationFrame(paint);
      // Reading what an option does buys 10 more seconds, once.
      let extended = false;
      app.element.querySelectorAll(".dc20ca-options details").forEach(d => d.addEventListener("toggle", () => {
        // Keep the whole window on screen as it grows or shrinks.
        const top = Math.max(8, Math.round((window.innerHeight - app.element.offsetHeight) / 2));
        app.setPosition({ top });
        if (!d.open || extended) return;
        extended = true; left += 10; paint();
      }));
      timer = setInterval(() => { left -= 1; paint(); if (left <= 0) { clearInterval(timer); app.close(); } }, 1000);
    }
  }).catch(() => null).finally(() => { clearInterval(timer); openWindows.delete(p.id); awaiting(p, false); });

  const picked = withOptions != null ? withOptions : typeof choice === "string" && choice.startsWith("use") ? Number(choice.slice(3)) : null;
  const option = picked != null ? p.options[picked] : null;
  const item = option && actor.items.get(option.itemId);
  if (!item) return { used: false };

  // Point the Reaction at the right token, then roll it (straight away for attacks, like DAS).
  const aim = canvas.tokens?.get(option.aimAt);
  if (aim) canvas.tokens.setTargets?.([aim.id]) ?? game.user.updateTokenTargets?.([aim.id]);
  canvas.tokens?.get(p.tokenId)?.control({ releaseOthers: true });
  if (p.kind === "mpEffectCast" && p.duel) prefillSpellDuel(p.duel);
  // Only counts as used if its card was posted (closing the dialog or popup cancels it).
  return { used: await rollAndWait(item, withOptions == null && option.quick && setting("reactionQuickRoll")) };
}

/** One option in a Reaction window: name, cost, what it does in a line, and the full text to open. */
async function optionHTML(actor, o, index) {
  const esc = s => foundry.utils.escapeHTML(String(s ?? ""));
  const item = actor.items.get(o.itemId);
  if (!item) return "";
  const facts = [];
  const d = dc20.barItemOf(item);
  if (d.defense) facts.push(`${d.bonus >= 0 ? "+" : ""}${d.bonus} ${t("VsDefense", { def: d.defense === "area" ? "AD" : "PD" })}`);
  const dmg = dc20.damageTextOf(item);
  if (dmg) facts.push(dmg);
  const what = dc20.summaryOf(item);
  const html = dc20.descriptionOf(item);
  const full = html ? await foundry.applications.ux.TextEditor.implementation.enrichHTML(html, { relativeTo: item, secrets: item.isOwner }) : "";
  // Quick options roll at once; this button opens DC20's roll window instead, to spend more AP or SP on it.
  const opts = o.quick && setting("reactionQuickRoll")
    ? `<button type="button" class="with-options" data-with-options="${index}" data-tooltip="${esc(t("WithOptionsHint"))}"><i class="fa-solid fa-sliders"></i> ${t("WithOptions")}</button>` : "";
  const line = `<span class="name"><img src="${esc(item.img)}" alt=""> ${esc(o.name)} <span class="cost">${esc(o.cost)}</span>${opts}</span>
    ${facts.length ? `<span class="facts">${esc(facts.join(" · "))}</span>` : ""}
    ${what ? `<span class="what">${esc(what)}</span>` : ""}`;
  return full
    ? `<details class="option"><summary>${line}<span class="more">${t("WhatItDoes")}</span></summary><div class="full">${full}</div></details>`
    : `<div class="option">${line}</div>`;
}

/** Tell every client a creature is deciding on a Reaction (the hourglass), or that it's done. */
function awaiting(p, on) {
  const data = { type: "awaiting", id: p.id, on, name: p.reactorName, what: t("Trigger.short." + p.kind) };
  game.socket.emit(SOCKET, data);   // everyone else sees the hourglass; not the one deciding
}

const waits = new Map();
function onAwaiting(data) {
  if (data.on) waits.set(data.id, data); else waits.delete(data.id);
  let box = document.getElementById("dc20ca-awaiting");
  if (!waits.size) return box?.remove();
  if (!box) {
    box = Object.assign(document.createElement("div"), { id: "dc20ca-awaiting" });
    document.body.append(box);
    box.addEventListener("click", ev => {
      const id = ev.target.closest("[data-skip]")?.dataset.skip;
      if (!id || !game.user.isGM) return;
      game.socket.emit(SOCKET, { type: "skipReaction", id });
      skipReaction(id);
    });
  }
  box.innerHTML = [...waits.values()].map(w => `<div class="wait"><i class="fa-solid fa-hourglass-half fa-spin"></i>
    ${foundry.utils.escapeHTML(t("WaitingFor", { name: w.name }))}${game.user.isGM ? ` <span class="dim">(${foundry.utils.escapeHTML(w.what)})</span>
    <button type="button" class="skip" data-skip="${foundry.utils.escapeHTML(w.id)}" data-tooltip="${foundry.utils.escapeHTML(t("SkipHint"))}">${t("Skip")}</button>` : ""}</div>`).join("");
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
function rollAndWait(item, quickRoll = false) {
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
    item.roll({ quickRoll });
  });
}
