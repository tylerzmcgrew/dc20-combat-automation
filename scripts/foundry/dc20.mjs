/**
 * Everything that knows how dc20rpg 0.10.7.1 stores its data lives here, so a system update
 * (0.11) only needs this file changed. The rules layer never sees dc20rpg objects.
 */
import { damageCategory, NO_AP_CONDITIONS, positionMods, effectMods } from "../rules/index.mjs";

const DC20 = () => window.DC20 ?? {};

// ------------------------------------------------------------------ roll cards

/** Is this a dc20rpg roll card with real targets (not the GM's selection or the dummy)? */
export function isTargetedRollCard(message) {
  return message?.system?.messageType === "roll" && message.targetTab === "target"
    && Array.isArray(message.system.targeted) && message.system.targeted.length > 0
    && message.targets && Object.keys(message.targets).length > 0;
}

/** "attack" | "check" | "other" */
export const actionTypeOf = message => ["attack", "check"].includes(message.system.actionType) ? message.system.actionType : "other";

/** "pd" | "ad" | undefined for the Defense an attack card targets. */
export function defenseOf(message) {
  const d = message.system.targetDefence;
  return d === "precision" ? "pd" : d === "area" ? "ad" : undefined;
}

/** The actor who made the roll. */
export function speakerActor(message) {
  const hash = `${message.speaker.actor}#${message.speaker.token}`;
  return DC20().DC20Target?.getActorFromTargetHash(hash) ?? game.actors.get(message.speaker.actor);
}

const formulaValue = f => (f.useModified ? f.modified : f.clear)?.value ?? 0;

/** One prepared DC20Target -> the planner's CardTarget. */
function cardTarget(message, target) {
  const outcome = target.attackOutcome;
  const saves = [
    ...Object.entries(target.rollRequests?.saves ?? {}).map(([k, r]) => ({ key: k, dc: r.dc, contest: false })),
    ...Object.entries(target.rollRequests?.contests ?? {}).map(([k]) => ({ key: k, contest: true }))
  ];
  let saveResult = null;
  if (target.targetRoll != null && target.contest != null) {
    const success = target.contest <= 0;   // dc20rpg: contest = DC - target's roll
    saveResult = { success, degree: Math.floor((success ? -target.contest : target.contest) / 5) };
  }
  return {
    id: target.targetHash,
    name: target.name,
    hit: actionTypeOf(message) === "attack" ? outcome?.type === "success" : null,
    critMiss: outcome?.label === "Critical Miss",
    checkFailed: actionTypeOf(message) === "check" && target.check != null && target.check < 0,
    saves,
    saveResult,
    damage: (target.calculated?.damage ?? []).map((f, index) => ({ index, value: formulaValue(f), type: (f.useModified ? f.modified : f.clear)?.type })),
    healing: (target.calculated?.healing ?? []).map((f, index) => ({ index, value: formulaValue(f) })),
    statuses: (target.statuses ?? []).map((s, index) => ({ index, id: s.id, display: s.display })).filter(s => s.display !== false),
    effects: (target.effects ?? []).map((e, index) => ({ index }))
  };
}

/** The planner's card model for a prepared roll message. */
export function cardModel(message) {
  return {
    actionType: actionTypeOf(message),
    targets: Object.values(message.targets).filter(t => t.actor && !t.actor.dummy).map(t => cardTarget(message, t))
  };
}

// ------------------------------------------------------------------ applying (same steps as the card's own buttons)

const triggerOnlyForId = id => ({ required: false, eventField: "triggerOnlyForId", filterMethod: f => !f || f === id });

export async function applyDamage(message, targetHash, index) {
  const target = message.targets[targetHash];
  const f = target?.calculated?.damage?.[index];
  if (!f) return null;
  const type = (f.useModified ? f.modified : f.clear)?.type;
  const value = formulaValue(f);
  await f.apply({ messageId: message.id });
  game.dc20rpg?.events?.runEventsFor("targetConfirm", target.actor, [triggerOnlyForId(message.speaker.actor)]);
  return { actor: target.actor, type, value, category: damageCategory(type) };
}

export async function applyHealing(message, targetHash, index) {
  const f = message.targets[targetHash]?.calculated?.healing?.[index];
  if (f) await f.apply({ messageId: message.id });
}

/** Mirrors the card's Roll Request button. Resolves when the target has rolled. */
export async function requestSave(message, targetHash, key) {
  const target = message.targets[targetHash];
  if (!target) return;
  const isContest = !!target.rollRequests?.contests?.[key];
  const request = target.rollRequests[isContest ? "contests" : "saves"][key];
  const statuses = (target.statuses ?? []).filter(s => !s.ignoreForDrm).map(s => s.id);
  const checkKey = isContest ? request.contestedKey : request.saveKey;
  const against = isContest ? message.winningRoll?.total : request.dc;
  const DC20Roll = DC20().DC20Roll;
  const details = ["phy", "men", "mig", "agi", "int", "cha"].includes(checkKey)
    ? DC20Roll.prepareSaveDetails(checkKey, { against, statuses })
    : DC20Roll.prepareCheckDetails(request.contestedKey, { against, statuses });
  const result = await target.actor.roll(details.checkKey, details.type, { sendToActorOwners: true }, details);
  if (!result) return;
  await message.gmUpdate({ [`system.targetRollStore.${target.actor.targetHash}`]: { roll: result._total, contestDC: isContest ? "coreRoll" : details.against } });
}

export async function applyStatus(message, targetHash, index) {
  const target = message.targets[targetHash];
  const status = target?.statuses?.[index];
  if (!status || status.display === false) return;
  const actor = speakerActor(message);
  const saveDC = actor?.system?.saveDC?.value ?? {};
  const extras = { ...status, actorId: actor?.id, against: Math.max(saveDC.spell ?? 0, saveDC.martial ?? 0) };
  if (message.system.sustain && actor) extras.sustain = { itemId: message.system.itemId, actorUuid: actor.uuid, isSustained: true };
  await target.actor.toggleStatusEffect(status.id, { active: true, extras });
}

export async function applyEffect(message, targetHash, index) {
  const target = message.targets[targetHash];
  const source = target?.effects?.[index];
  if (!source) return;
  const Effect = DC20().DC20RpgActiveEffect ?? CONFIG.ActiveEffect.documentClass;
  const actor = speakerActor(message);
  const effectData = foundry.utils.deepClone(source);
  Effect.enhanceEffectData(effectData, { sustain: message.system.sustain, actor, itemId: message.system.itemId });
  effectData.system.chatMessageId = message.id;
  foundry.utils.setProperty(effectData, "flags.dc20rpg.applierHash", `${message.speaker.actor}#${message.speaker.token}`);
  await Effect.gmCreate(effectData, { parent: target.actor, ignoreResponse: true });
}

// ------------------------------------------------------------------ actors and items

/** Condition ids the actor has, with stacks. */
export function conditionsOf(actor) {
  const out = {};
  for (const id of actor?.statuses ?? []) out[id] = actor.statuses?.get?.(id)?.stack ?? 1;
  return out;
}

export const apOf = actor => actor?.system?.resources?.ap?.value ?? 0;

/** Reaction Points left (Epic / Legendary monsters keep them as a custom resource). */
export function rpOf(actor) {
  const custom = actor?.system?.resources?.custom ?? {};
  const rp = custom["reaction-points"] ?? Object.values(custom).find(r => /reaction point/i.test(r?.label ?? r?.name ?? ""));
  return Number(rp?.value) || 0;
}

/** AP an item costs (dc20rpg uses costs.resources.ap or the older actionPoint). */
export function apCostOf(item) {
  const r = item?.system?.costs?.resources ?? {};
  const v = r.ap ?? r.actionPoint;
  return typeof v === "number" ? v : 0;
}

/** Is this item an MP Effect (a Spell, or anything that costs Mana)? */
export function isMpEffect(item) {
  const mana = item?.system?.costs?.resources?.mana;
  return item?.type === "spell" || (typeof mana === "number" && mana > 0);
}

/** The actor's Reaction items: { item, text } */
export function reactionItems(actor) {
  return (actor?.items ?? []).filter(i => i.system?.isReaction).map(item => ({ item, key: item.system.itemKey, text: item.system.description ?? "" }));
}

/**
 * Melee attacks the actor could make for an Opportunity Attack, best first: equipped melee weapons,
 * other melee weapons (Unarmed Strike), monster attack features, then the basic Attack action.
 * @returns {{id:string, name:string}[]}
 */
export function meleeAttackOptions(actor) {
  const isAttack = i => ["weapon", "feature", "basicAction"].includes(i.type)
    && i.system?.actionType === "attack" && (i.system?.attackFormula?.checkType ?? "attack") === "attack";
  const isMelee = i => i.type === "weapon" ? i.system?.weaponType === "melee" : !Number(i.system?.range?.normal);
  const rank = i => i.type === "weapon" ? (i.system?.statuses?.equipped ? 0 : 1) : i.type === "basicAction" ? 3 : 2;
  return (actor?.items ?? []).filter(i => isAttack(i) && isMelee(i))
    .sort((a, b) => rank(a) - rank(b)).map(i => ({ id: i.id, name: i.name }));
}

/** Melee reach bonus from wielded weapons with the Reach property, plus global melee range bonuses. */
export function reachBonusOf(actor) {
  let weaponReach = 0;
  for (const i of actor?.items ?? []) {
    if (i.type !== "weapon" || !i.system?.statuses?.equipped) continue;
    const r = i.system?.properties?.reach;
    if (r?.active) weaponReach = Math.max(weaponReach, Number(r.value) || 1);
  }
  return { weaponReach, bonus: Number(actor?.system?.globalModifier?.martial?.range?.melee) || 0 };
}

export const isMonster = actor => actor?.type === "npc";

/** Sustained effects on an actor: { key, name } */
export function sustainedOf(actor) {
  return Object.entries(actor?.system?.sustain ?? {}).map(([key, s]) => ({ key, name: s?.name ?? key }));
}

export async function dropSustain(actor, key, reason) {
  if (typeof actor?.dropSustain === "function") await actor.dropSustain(key, reason);
}

// ------------------------------------------------------------------ action bar and targeting

const RES_KEYS = ["ap", "stamina", "mana", "grit", "health"];

/** Current and max of the basic resources: {ap: {value, max}, ...}. */
export function resourcesOf(actor) {
  const r = actor?.system?.resources ?? {};
  const out = Object.fromEntries(RES_KEYS.map(k => [k, { value: Number(r[k]?.value) || 0, max: Number(r[k]?.max) || 0 }]));
  // NPC Stamina and Mana added as custom resources ("stamina" / "mana"), the way DC20 V0.10.5 Token Improvements does it.
  for (const k of ["stamina", "mana"]) {
    const c = r.custom?.[k];
    if (!out[k].max && c) out[k] = { value: Number(c.value) || 0, max: Number(c.max) || 0 };
  }
  return out;
}

/** The item's description as HTML. */
export const descriptionOf = item => String(item?.system?.description ?? "");

/** One or two plain sentences on what an item does: its "Reaction:" / "Effect:" part if it has one, else the start. */
export function summaryOf(item, max = 220) {
  const text = descriptionOf(item).replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&")
    .replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim();
  if (!text) return "";
  const LABELS = "DC Tip|Range|Trigger|Reaction|Effect|Duration|Cost|Requirement|Contest|Outcomes?|Enhancements?|Maneuver Enhancements?|Spell Enhancements?";
  // Stop at the next "Label:" or at an enhancements heading (those have no colon).
  const STOP = `\\s(?:${LABELS}):|\\s(?:Maneuver |Spell )?Enhancements\\b`;
  const part = text.match(new RegExp(`(?:Reaction|Effect):\\s*(.+?)(?=${STOP}|$)`, "i"))?.[1];
  let s = (part ?? text.split(new RegExp(STOP, "i"))[0]).trim();
  if (s.length > max) s = s.slice(0, max).replace(/\s+\S*$/, "") + "…";
  return s;
}

/** "melee" | "ranged" | "area" for an item, the way DC20's range check sees it. */
export function rangeTypeOf(item) {
  const s = item.system;
  if (Object.keys(s.areas ?? {}).length) return "area";
  if (s.actionType === "attack") return s.attack?.rangeType || "melee";
  return s.range?.normal != null ? "ranged" : "melee";
}

/** Martial or spell, for global range bonuses. */
function checkTypeOf(item) {
  const s = item.system;
  if (s.actionType === "attack") return s.attack?.checkType;
  if (s.check?.checkKey === "mar") return "martial";
  if (s.check?.checkKey === "spe") return "spell";
  return null;
}

/** Ranges in Spaces with Reach and global bonuses, like DC20's own range check. */
export function rangesOf(item) {
  const s = item.system, actor = item.actor, ct = checkTypeOf(item);
  const gm = key => (ct && Number(actor?.system?.globalModifier?.[ct]?.range?.[key])) || 0;
  const reach = s.properties?.reach?.active ? Number(s.properties.reach.value) || 0 : 0;
  let normal = s.range?.normal ?? null, max = s.range?.max ?? null;
  if (rangeTypeOf(item) === "ranged" && s.inventory) {
    if (normal == null) normal = 0;
    if (max == null) max = 2 * Math.max(1, actor?.system?.attributes?.mig?.current ?? 1);
  }
  return {
    melee: (s.range?.melee || 1) + reach + gm("melee"),
    normal: normal == null ? null : normal + gm("normal"),
    max: max == null ? null : max + gm("max")
  };
}

/** Does long range give this actor Disadvantage with this item? */
export function longRangeHurts(item) {
  const ct = checkTypeOf(item);
  return !(ct && item.actor?.system?.globalModifier?.[ct]?.ignore?.longRange);
}

/** Flanking, cover, Close Quarters, Unwieldy and the Multiple Check Penalty for an attack, read as DC20's roll reads them. */
export function attackPosition(token, item, target, boxOf) {
  const s = item.system, menu = s.rollMenu ?? {}, actor = item.actor;
  const rule = key => { try { return game.settings.get("dc20rpg", key); } catch { return true; } };
  const out = (tk, list) => list.some(id => tk.actor?.hasAnyStatus?.([id]) ?? tk.actor?.statuses?.has(id));
  const enemies = of => {
    const sides = CONFIG.Token.documentClass.getEnemyTokenDispositionsFor?.(of.document.disposition);
    return canvas.tokens.placeables.filter(tk => tk.actor && tk.id !== of.id && !out(tk, ["incapacitated", "dead"])
      && (sides ? sides.includes(tk.document.disposition) : hostileTo(of, tk)));
  };
  const box = tk => ({ id: tk.id, box: boxOf(tk) });
  const isAttack = s.actionType === "attack", type = menu.rangeType || rangeTypeOf(item);
  const given = target.actor?.system?.globalModifier?.provide ?? {};
  const mcp = (actor?.type === "companion" && actor.companionOwner && actor.system.shareWithCompanionOwner?.mcp ? actor.companionOwner : actor)?.system?.mcp ?? [];
  return positionMods({
    attacker: box(token), target: box(target), rangeType: isAttack ? type : "other",
    foes: enemies(target).map(tk => ({ ...box(tk), prone: out(tk, ["prone"]) })),
    threats: enemies(token).map(tk => ({ ...box(tk), threat: Number(tk.actor.system?.globalModifier?.melee?.threat) || 1 })),
    cover: !isAttack ? null : menu.tqCover || given.tqCover ? "threeQuarter" : menu.halfCover || given.halfCover ? "half" : null,
    flanked: isAttack && !!menu.flanks,
    unwieldy: isAttack && !!s.properties?.unwieldy?.active,
    closeQuarters: isAttack && !actor?.system?.globalModifier?.[s.attack?.checkType]?.ignore?.closeQuarters
      && (menu.rangeType && menu.rangeType !== s.attack?.rangeType ? menu.rangeType === "ranged" : !!s.attack?.closeQuarters),
    penalties: menu.ignoreMCP ? 0 : mcp.filter(k => k === item.checkKey).length,
    flankingRules: rule("enableFlankingCheck"), closeQuartersRules: rule("enableCloseQuarters")
  });
}

/**
 * Conditions and other effects on the attacker and the target that change this attack, read from the same entries
 * DC20's roll reads, plus what is already set in the item's roll menu (two-handed Versatile, enhancements, AP for ADV).
 */
export function attackEffects(item, target, distance) {
  const s = item.system, menu = s.rollMenu ?? {}, actor = item.actor;
  if (s.actionType !== "attack" || !actor) return [];
  const read = (a, side) => (a?.system?.dynamicRollModifier?.[side]?.attack ?? []).flatMap(json => {
    try {
      const e = JSON.parse(`{${json}}`);
      if (typeof e.modifier === "string" && e.modifier.includes("@")) e.modifier = Roll.replaceFormulaData(e.modifier, a.getRollData(), { missing: "0" });
      return [e];
    } catch { return []; }   // DC20 reports a broken entry itself when rolling
  });
  const own = read(actor, "onYou");
  if (menu.versatile) own.push({ label: game.i18n.localize("DC20CA.Position.versatile"), modifier: "+2" });
  for (const enh of item.enhancements?.active?.values?.() ?? []) {
    const m = enh.modifications ?? {}, n = Number(enh.number) || 0;
    if (!enh.active || !n) continue;
    if (m.rollLevelChange && m.rollLevel?.value) own.push({ label: enh.name, type: m.rollLevel.type, value: n * m.rollLevel.value });
    if (m.modifiesCoreFormula && m.coreFormulaModification) own.push({ label: enh.name, modifier: m.coreFormulaModification.repeat(n) });
  }
  if (menu.apCost > 0) own.push({ label: "AP", type: "adv", value: menu.apCost });
  if (menu.gritCost > 0) own.push({ label: "Grit", type: "adv", value: menu.gritCost });
  return effectMods({ own, against: read(target.actor, "againstYou"), attackType: s.attack?.checkType, rangeType: menu.rangeType || s.attack?.rangeType, attackerId: actor.id, distance });
}

/** Everything the bar and targeting need to know about an item, as plain data. */
const NO_TARGET_ACTIONS = ["hide", "search", "dodge", "fullDodge", "disengage", "fullDisengage", "object", "move", "sustain"];

export function barItemOf(item) {
  const s = item.system;
  const res = s.costs?.resources ?? {};
  const costs = Object.fromEntries(RES_KEYS.map(k => [k, Number(res[k]) || 0]));
  const charges = s.costs?.charges?.max != null ? { current: s.costs.charges.current, max: s.costs.charges.max } : null;
  const hasCost = Object.values(costs).some(v => v > 0) || !!charges;
  return {
    id: item.id, name: item.name, img: item.img, type: item.type,
    actionType: s.actionType || "", isReaction: !!s.isReaction, hasCost, costs, charges,
    equipped: item.type === "weapon" ? (s.statuses?.equipped || s.unarmedStrike || s.naturalWeapon || s.itemKey === "unarmedStrike") : null,
    rangeType: rangeTypeOf(item), ranges: rangesOf(item),
    areaCount: Object.keys(s.areas ?? {}).length, targetCount: s.target?.count ?? null,
    // Hide and Search are Checks with nobody to pick: don't ask for a target.
    targetType: s.target?.type || (item.type === "basicAction" && NO_TARGET_ACTIONS.includes(s.itemKey) ? "self" : ""),
    bonus: Number(s.rollConfig?.rollModifier) || 0,
    defense: s.actionType === "attack" ? (s.attack?.targetDefence === "area" ? "area" : "precision") : null
  };
}

/** A target's PD or AD. */
export const defenseValue = (actor, key) => Number(actor?.system?.defences?.[key]?.value) || 0;

/** Can't spend AP (Incapacitated and the like). */
export const cannotSpendAP = actor => [...(actor?.statuses ?? [])].some(s => NO_AP_CONDITIONS.includes(s));

/** The maneuvers and other enhancements DC20's roll window offers for this item (its own, its weapon's and copied ones). */
export function enhancementsOf(item) {
  return [...(item?.enhancements?.all?.values?.() ?? [])].filter(e => !e.hide).map(e => ({
    key: e.key, name: e.name, number: Number(e.number) || 0, repeatable: !!e.repeatable, source: e.sourceName ?? "", description: e.description ?? "",
    costs: Object.fromEntries(RES_KEYS.map(k => [k, parseInt(e.resources?.[k], 10) || 0])),   // negative = pays part of another cost
    once: RES_KEYS.filter(k => String(e.resources?.[k] ?? "").includes("!")),   // DC20 writes "1!" for a cost paid once
    up: () => e.toggleUp(), down: () => e.toggleDown(), reset: () => e.clear()
  }));
}

/** barItemOf with what the enhancements switched on change about aiming: longer range, or PD instead of AD and back. */
export function aimedItemOf(item) {
  const data = barItemOf(item);
  for (const e of item.enhancements?.active?.values?.() ?? []) {
    const m = e.modifications ?? {}, n = Number(e.number) || 0;
    if (m.addsRange) for (const k of ["melee", "normal", "max"]) {
      const more = (Number(m.bonusRange?.[k]) || 0) * n;
      if (more && data.ranges[k] != null) data.ranges = { ...data.ranges, [k]: data.ranges[k] + more };
    }
    if (m.overrideTargetDefence && data.defense) data.defense = m.targetDefenceType === "area" ? "area" : "precision";
  }
  return data;
}

/** Roll an item through DC20's own dialog (shift = quick roll). */
export const rollItem = (item, quickRoll = false) => item.roll({ quickRoll });

/** "2 Slashing" / "1d6 Healing": the item's damage and healing formulas, for tooltips. */
export function damageTextOf(item) {
  const cap = s => s ? s[0].toUpperCase() + s.slice(1) : "";
  // Monsters' damage is often "@sdmg" (their scaling damage): show the number instead.
  const sdmg = String(item?.actor?.system?.scaling?.damage ?? "");
  return Object.values(item?.system?.formulas ?? {}).filter(f => f?.formula)
    .map(f => `${sdmg ? String(f.formula).replace(/@sdmg\b/g, sdmg) : f.formula} ${cap(f.category === "healing" ? (f.type || "healing") : f.type)}`.trim()).join(" + ");
}

/** Hostile tokens as DC20 sees sides: opposite dispositions (neutral counts as neither). */
export const hostileTo = (a, b) => a.document.disposition * b.document.disposition === -1;

/** The attack a click on an enemy makes: best melee attack in reach, else the best ranged one. */
export function basicAttackFor(actor, rangedOk = true) {
  const melee = meleeAttackOptions(actor).map(o => actor.items.get(o.id)).filter(Boolean);
  const ranged = (actor?.items ?? []).filter(i => ["weapon", "feature"].includes(i.type) && i.system?.actionType === "attack"
    && rangeTypeOf(i) === "ranged" && (i.type !== "weapon" || i.system?.statuses?.equipped));
  return { melee: melee[0] ?? null, ranged: rangedOk ? ranged[0] ?? null : null };
}

/** What moving costs this token right now, the way dc20rpg charges it (see moveBudget). */
export function movementOf(doc) {
  const actor = doc?.actor;
  const action = doc?.movementAction || "ground";
  const speed = Number(actor?.system?.movement?.[action]?.current ?? actor?.system?.movement?.ground?.current) || 0;
  let extraAP = true;
  try { extraAP = game.settings.get("dc20rpg", "spendMoreApOnMovePoints") !== "never"; } catch { /* older system */ }
  return {
    charged: !!doc?.shouldSubtractMovePoints?.(),
    movePoints: Number(actor?.system?.movePoints) || 0,
    speed, extraAP,
    ap: Number(actor?.system?.resources?.ap?.value) || 0
  };
}

/** dc20rpg's Object Action (a basic action item). Taking it provokes Opportunity Attacks. */
export function isObjectAction(item) {
  return item?.type === "basicAction" && (item.system?.itemKey === "object" || item.flags?.dc20BasicActionKey === "object");
}

/** Weapons and Spell Focuses: drawing one provokes Opportunity Attacks. */
export function isWeaponOrFocus(item) {
  return ["weapon", "spellFocus"].includes(item?.type) && item.system?.itemKey !== "unarmedStrike";
}

/** Things you can carry and pick up off the ground. */
export function isPhysicalItem(item) {
  return ["weapon", "equipment", "spellFocus", "consumable", "loot"].includes(item?.type);
}

// ------------------------------------------------------------------ in hand

/** Everything held in a hand: Weapons, Shields, Spell Focuses (not natural weapons or Unarmed Strikes). */
export function handItemsOf(actor) {
  return actor.items.filter(i => {
    const s = i.system ?? {};
    if (i.type === "weapon") return !(s.unarmedStrike || s.naturalWeapon || s.itemKey === "unarmedStrike");
    return i.type === "spellFocus" || (i.type === "equipment" && ["lshield", "hshield"].includes(s.equipmentType));
  });
}

export const weaponSlotCount = actor => Object.keys(actor.equipmentSlots?.weapon?.slots ?? {}).length || 2;

/**
 * Equip or unequip through dc20rpg. An item marked equipped that isn't really in its slot is only unmarked:
 * dc20rpg would empty the slot of whatever is there instead, or never finish when no slot is named.
 */
export async function setEquipped(item, on, slot = null) {
  const st = item.system.statuses ?? {}, link = st.slotLink ?? {};
  if (!!st.equipped === on) return;
  const inSlot = item.actor?.equipmentSlots?.[link.category]?.slots?.[link.key]?.itemId === item.id;
  if (!on && !inSlot && (link.key || link.predefined)) {
    return item.update({ "system.statuses.equipped": false, "system.statuses.slotLink.category": "", "system.statuses.slotLink.key": "" });
  }
  return item.equip(on ? { forceEquip: true, ...(slot ? { slot } : {}) } : { forceUneqip: true });
}

/** The weapon slots nothing is really in, main hand first. */
export function freeWeaponSlots(actor) {
  return Object.values(actor.equipmentSlots?.weapon?.slots ?? {}).filter(s => !actor.items.get(s.itemId))
    .sort((a, b) => (b.key === "mainHand") - (a.key === "mainHand")).map(s => ({ category: "weapon", key: s.key }));
}
