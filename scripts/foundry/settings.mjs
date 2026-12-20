import { MODULE_ID } from "../constants.mjs";

const AUTO_OFF = { auto: "DC20CA.Choice.auto", off: "DC20CA.Choice.off" };

export function registerSettings() {
  const world = (key, type, def, extra = {}) => game.settings.register(MODULE_ID, key, {
    name: `DC20CA.Setting.${key}.name`, hint: `DC20CA.Setting.${key}.hint`,
    scope: "world", config: true, type, default: def, ...extra
  });
  world("autoApply", Boolean, true);
  world("damage", String, "auto", { choices: AUTO_OFF });
  world("healing", String, "auto", { choices: AUTO_OFF });
  world("saves", String, "auto", { choices: AUTO_OFF });
  world("conditions", String, "auto", { choices: AUTO_OFF });
  world("summary", Boolean, true);
  world("reactionPrompts", Boolean, true);
  world("reactionTimeout", Number, 30, { range: { min: 0, max: 120, step: 5 } });
  world("reactionQuickRoll", Boolean, true);
  world("oneSustainOutOfCombat", Boolean, true);
  world("endExpiredEffects", Boolean, true);
  world("hitChance", String, "all", { choices: { all: "DC20CA.Choice.all", gm: "DC20CA.Choice.gm", off: "DC20CA.Choice.hide" } });
  const client = (key, def, extra = {}) => world(key, Boolean, def, { scope: "client", ...extra });
  const refresh = () => game.modules.get(MODULE_ID).api?.refreshHud?.();
  world("hudSize", Number, 100, { scope: "client", range: { min: 50, max: 150, step: 5 },
    onChange: () => game.modules.get(MODULE_ID).api?.applyScale?.() });
  client("actionBar", true, { onChange: refresh });
  client("hideHotbar", true, { onChange: refresh });
  client("basicActionsRow", true, { onChange: refresh });
  client("targetingMode", true);
  client("clickToAttack", true);
  client("mouseQuickRoll", false);
  client("initiativeStrip", true, { onChange: () => game.modules.get(MODULE_ID).api?.refreshStrip?.() });
  client("partyPortraits", true, { onChange: () => game.modules.get(MODULE_ID).api?.refreshStrip?.() });
  client("floatingText", true);
  client("movePreview", true);
  client("releaseTargets", true);
}

export const setting = key => game.settings.get(MODULE_ID, key);

/** The planner's settings object. */
export function resolveSettings() {
  return { damage: setting("damage"), healing: setting("healing"), saves: setting("saves"), conditions: setting("conditions") };
}
