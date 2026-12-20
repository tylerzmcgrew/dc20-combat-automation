/**
 * Reaction triggers: read the Trigger text of a Reaction, and find who can react to an event.
 *
 * Rules: a creature can take a Reaction on another creature's turn if it meets the Reaction's
 * Prerequisite and Trigger. Only 1 Reaction per Trigger. Reactions cost AP (or Reaction Points for
 * Epic and Legendary monsters), so Incapacitated creatures can't take them.
 *
 * Trigger kinds (events the Foundry layer reports):
 *   leavesMelee      a creature uses its movement to leave the reactor's Melee Range
 *   mpEffectCast     a creature casts an MP Effect (Spell Duel: caster or a target within 5 Spaces)
 *   targetedByAttack a target is targeted by an Attack (defense: "pd", "ad" or "any")
 *   hitByAttack      a target is Hit by an Attack
 *   takesDamage      the reactor takes damage (category: "elemental", ... or "any")
 *   failsCheck       a target fails a Check
 */
import { payFor } from "./action-points.mjs";

/** Reactions whose triggers are known by dc20rpg itemKey (the system's basic actions). */
export const KNOWN_TRIGGERS = {
  opportunityAttack: { kind: "leavesMelee", who: "enemy", cost: 1 },
  spellDuel: { kind: "mpEffectCast", who: "any", range: 5, cost: "matchCaster" }
};

/**
 * Turn a Reaction's Trigger sentence into a trigger object. Returns null if it can't be read,
 * so the Foundry layer can leave that Reaction to the players.
 * @param {string} text  the description, or just its "Trigger:" sentence (HTML is fine)
 * @returns {null|{kind:string, who:"self"|"selfOrOther"|"other"|"enemy"|"any", defense?:string,
 *   category?:string, range?:number}}
 */
export function parseTrigger(text) {
  if (!text) return null;
  let t = String(text).replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;/g, " ").replace(/[’‘]/g, "'").replace(/\s+/g, " ");
  const m = t.match(/Trigger:?\s*(.+?)(?:\s(?:Reaction|Effect|Contest|Outcomes?|Cost):|$)/i);
  t = (m ? m[1] : t).trim().toLowerCase();

  const includesSelf = /including yourself/.test(t);
  const youOnly = /^(when )?you('re| are| take| fail)/.test(t);
  const who = youOnly ? "self" : includesSelf ? "selfOrOther" : "other";
  const range = (t.match(/within (\d+) spaces?/) || [])[1];
  const withRange = o => (range ? { ...o, range: Number(range) } : o);

  if (/leave[s]? your melee range|uses its movement to leave/.test(t)) return { kind: "leavesMelee", who: "enemy" };
  if (/mp effect being cast|cast(s|ing)? a spell/.test(t)) return withRange({ kind: "mpEffectCast", who: "any" });
  if (/targeted by an attack/.test(t)) {
    const defense = /against its ad\b/.test(t) ? "ad" : /against its pd\b/.test(t) ? "pd" : "any";
    return withRange({ kind: "targetedByAttack", who, defense });
  }
  if (/(is|are|you're) hit by an attack/.test(t)) return withRange({ kind: "hitByAttack", who });
  if (/take[s]? (\w+ )?damage/.test(t)) {
    const cat = (t.match(/take[s]? (physical|elemental|mystical|\w+)\s+damage/) || [])[1];
    const category = ["physical", "elemental", "mystical"].includes(cat) ? cat : (cat && cat !== "any" ? cat : "any");
    return { kind: "takesDamage", who: youOnly ? "self" : who, category };
  }
  if (/fails? (a|an) (check|save)/.test(t)) return withRange({ kind: "failsCheck", who: youOnly ? "self" : who });
  return null;
}

/**
 * Who may react to an event, and with what.
 * @param {object} event
 * @param {string} event.kind
 * @param {string} event.id         a unique id for this trigger (1 Reaction per Trigger)
 * @param {string} event.sourceId   who did it (the attacker, caster or mover)
 * @param {string[]} [event.subjectIds] who it happened to (the targets, the one who took damage...)
 * @param {string} [event.defense]  "pd" or "ad" for attacks
 * @param {string[]} [event.damageCategories] e.g. ["elemental"]
 * @param {object[]} candidates  one per creature that might react:
 *   { id, ap, rp?, isMonster?, conditions:[], hostileTo:(id)=>boolean, canSee:(id)=>boolean,
 *     distanceTo:(id)=>number (Spaces), reactedTo?:string[], leftMeleeOf?:boolean,
 *     reactions:[{ itemId, name, trigger, cost, range? }] }
 * @returns {{reactorId:string, itemId:string, name:string, pay:{ap:number, rp:number}, subjectId?:string}[]}
 */
export function findReactions(event, candidates) {
  const out = [];
  const subjects = event.subjectIds ?? [];
  for (const c of candidates) {
    if (c.id === event.sourceId && event.kind !== "takesDamage") continue; // not on your own action
    if ((c.reactedTo ?? []).includes(event.id)) continue;               // 1 Reaction per Trigger
    for (const r of c.reactions ?? []) {
      const trg = r.trigger;
      if (!trg || trg.kind !== event.kind) continue;
      const subjectId = matchSubject(trg, event, c, subjects);
      if (subjectId === false) continue;
      const cost = typeof r.cost === "number" ? r.cost : (event.apCost ?? 1);
      const pay = payFor({ cost, ap: c.ap ?? 0, rp: c.rp ?? 0, useRP: !!c.isMonster, conditions: c.conditions ?? [] });
      if (!pay.ok) continue;
      out.push({ reactorId: c.id, itemId: r.itemId, name: r.name, pay: { ap: pay.ap, rp: pay.rp }, subjectId: subjectId ?? undefined });
      break; // one prompt per creature per trigger; the prompt lists the first fitting Reaction
    }
  }
  return out;
}

/** Returns the subject the reaction is for (or null when there is none), or false if it doesn't fit. */
function matchSubject(trg, event, c, subjects) {
  const inRange = id => trg.range == null || (c.distanceTo?.(id) ?? Infinity) <= trg.range;
  const sees = id => id === c.id || (c.canSee?.(id) ?? true);

  switch (trg.kind) {
    case "leavesMelee":
      return c.leftMeleeOf && c.hostileTo?.(event.sourceId) && sees(event.sourceId) ? null : false;
    case "mpEffectCast": {
      // Spell Duel: you see it cast, and the caster or a target is within range (5 Spaces).
      if (!sees(event.sourceId)) return false;
      const range = trg.range ?? 5;
      const near = [event.sourceId, ...subjects].some(id => (c.distanceTo?.(id) ?? Infinity) <= range);
      return near && c.hostileTo?.(event.sourceId) !== false ? null : false;
    }
    case "targetedByAttack":
    case "hitByAttack":
    case "failsCheck": {
      if (trg.defense && trg.defense !== "any" && event.defense && trg.defense !== event.defense) return false;
      for (const id of subjects) {
        if (id === c.id && trg.who === "other") continue;
        if (id !== c.id && trg.who === "self") continue;
        // Helping others: only allies of the reactor, when the attacker is an enemy.
        if (id !== c.id && c.hostileTo?.(id)) continue;
        if (sees(id) && inRange(id)) return id;
      }
      return false;
    }
    case "takesDamage": {
      if (!subjects.includes(c.id)) return false;
      if (trg.category && trg.category !== "any" && !(event.damageCategories ?? []).includes(trg.category)
        && !(event.damageTypes ?? []).includes(trg.category)) return false;
      return c.id;
    }
  }
  return false;
}

/**
 * Did a move leave the reactor's Melee Range? Distances in Spaces, measured by the Foundry layer.
 * Leaving means it started within reach and ended outside it.
 */
export function leftMeleeRange(distanceBefore, distanceAfter, reach = 1) {
  return distanceBefore <= reach && distanceAfter > reach;
}
