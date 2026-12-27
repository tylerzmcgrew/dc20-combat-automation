/** Which tab of the settings window each setting is on (no Foundry). World settings are the GM's; the rest are per computer. */
export const SETTINGS_TABS = {
  automation: { icon: "fa-solid fa-gears", keys: ["autoApply", "damage", "healing", "saves", "conditions", "summary", "oneSustainOutOfCombat", "endExpiredEffects"] },
  reactions: { icon: "fa-solid fa-bolt", keys: ["reactionPrompts", "reactionTimeout", "reactionQuickRoll"] },
  bar: { icon: "fa-solid fa-grip", keys: ["hudTheme", "hudSize", "actionBar", "hideHotbar", "basicActionsRow", "weaponSets", "barFade"] },
  targeting: { icon: "fa-solid fa-crosshairs", keys: ["hitChance", "targetingMode", "targetingManeuvers", "clickToAttack", "mouseQuickRoll", "releaseTargets"] },
  turns: { icon: "fa-solid fa-hourglass-half", keys: ["initiativeStrip", "enemyHealth", "partyPortraits", "turnFocus", "gmTurnFocus", "floatingText", "movePreview"] }
};
