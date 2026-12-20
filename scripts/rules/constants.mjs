/**
 * DC20 rules constants (DC20 0.10.5 rules, as shipped in the dc20rpg 0.10.7.1 Rules compendium).
 * Nothing in scripts/rules/ may touch Foundry: no game, CONFIG, Hooks, ui or foundry globals.
 */

/** Every creature has at most 4 Action Points. */
export const AP_MAX = 4;

/** At most 4 Action Points and Reaction Points can be spent on one Action or Reaction. */
export const MAX_POINTS_PER_ACTION = 4;

/** Damage types by DR category. PDR, EDR and MDR each cover one category. */
export const DAMAGE_CATEGORIES = {
  physical: ["bludgeoning", "piercing", "slashing"],
  elemental: ["cold", "corrosion", "fire", "lightning", "poison"],
  mystical: ["psychic", "radiant", "umbral"]
};

/** Which DR key protects each category. */
export const DR_FOR_CATEGORY = { physical: "pdr", elemental: "edr", mystical: "mdr" };

/** True damage can't be reduced or modified in any way. */
export const TRUE_DAMAGE = "true";

export function damageCategory(type) {
  for (const [category, types] of Object.entries(DAMAGE_CATEGORIES)) if (types.includes(type)) return category;
  return null;
}

/** Hit degrees: each 5 over the Defense is one step. */
export const HIT_DEGREES = ["hit", "heavy", "brutal"];

/**
 * Conditions that stop a creature from spending AP, and so from taking Reactions.
 * Incapacitated: "You can't spend Actions Points or use Minor Actions."
 * Paralyzed, Unconscious and Petrified include Incapacitated.
 */
export const NO_AP_CONDITIONS = ["incapacitated", "paralyzed", "unconscious", "petrified", "dead"];

/** Conditions that can stack (dc20rpg marks them stackable). */
export const STACKABLE_CONDITIONS = [
  "bleeding", "burning", "doomed", "exhaustion", "exposed", "hindered", "dazed",
  "disoriented", "impaired", "weakened", "slowed", "stunned"
];

/** Caps for stacking conditions where the rules or the system set one. */
export const CONDITION_STACK_CAP = { exhaustion: 6, stunned: 4 };
