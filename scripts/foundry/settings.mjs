import { MODULE_ID } from "../constants.mjs";
import { settingsWindow } from "./settings-window.mjs";

const AUTO_OFF = { auto: "DC20CA.Choice.auto", off: "DC20CA.Choice.off" };

export const THEMES = ["gold", "steel", "violet", "forest", "crimson"];
/** The HUD's colours are CSS variables, one set per theme (styles/automation.css). */
export const applyTheme = () => { document.body.dataset.dc20caTheme = setting("hudTheme"); };

export function registerSettings() {
  // The settings are all in the module's own window (settings-window.mjs), so Foundry's list shows one button.
  game.settings.registerMenu(MODULE_ID, "window", { name: "DC20CA.Settings.Title", label: "DC20CA.Settings.Open", hint: "DC20CA.Settings.Hint",
    icon: "fa-solid fa-gears", type: settingsWindow(), restricted: false });
  const world = (key, type, def, extra = {}) => game.settings.register(MODULE_ID, key, {
    name: `DC20CA.Setting.${key}.name`, hint: `DC20CA.Setting.${key}.hint`,
    scope: "world", config: false, type, default: def, ...extra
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
  world("enemyHealth", String, "tiers", { choices: { exact: "DC20CA.Choice.exact", tiers: "DC20CA.Choice.tiers", none: "DC20CA.Choice.none" },
    onChange: () => game.modules.get(MODULE_ID).api?.refreshStrip?.() });
  world("hitChance", String, "all", { choices: { all: "DC20CA.Choice.all", gm: "DC20CA.Choice.gm", off: "DC20CA.Choice.hide" } });
  const client = (key, def, extra = {}) => world(key, Boolean, def, { scope: "client", ...extra });
  const refresh = () => game.modules.get(MODULE_ID).api?.refreshHud?.();
  world("hudSize", Number, 100, { scope: "client", range: { min: 50, max: 150, step: 5 },
    onChange: () => game.modules.get(MODULE_ID).api?.applyScale?.() });
  world("hudTheme", String, "gold", { scope: "client", choices: Object.fromEntries(THEMES.map(k => [k, `DC20CA.Theme.${k}`])), onChange: applyTheme });
  client("actionBar", true, { onChange: refresh });
  client("hideHotbar", true, { onChange: refresh });
  client("basicActionsRow", true, { onChange: refresh });
  client("weaponSets", true, { onChange: refresh });
  world("barFade", Number, 60, { scope: "client", range: { min: 10, max: 100, step: 5 }, onChange: refresh });
  client("turnFocus", true);
  world("gmTurnFocus", String, "npc", { scope: "client", choices: { never: "DC20CA.Choice.never", npc: "DC20CA.Choice.npc", everyTurn: "DC20CA.Choice.everyTurn" } });
  client("targetingMode", true);
  client("targetingManeuvers", true);
  client("clickToAttack", true);
  client("mouseQuickRoll", false);
  client("initiativeStrip", true, { onChange: () => game.modules.get(MODULE_ID).api?.refreshStrip?.() });
  client("partyPortraits", true, { onChange: () => game.modules.get(MODULE_ID).api?.refreshStrip?.() });
  client("floatingText", true);
  client("movePreview", true);
  client("releaseTargets", true);
}

export function registerKeys() {
  game.keybindings.register(MODULE_ID, "swapWeapons", {
    name: "DC20CA.Sets.Key", hint: "DC20CA.Sets.KeyHint", editable: [{ key: "KeyX" }],
    onDown: () => { game.modules.get(MODULE_ID).api?.swapSet?.(); return true; }
  });
}

export const setting = key => game.settings.get(MODULE_ID, key);

/** The planner's settings object. */
export function resolveSettings() {
  return { damage: setting("damage"), healing: setting("healing"), saves: setting("saves"), conditions: setting("conditions") };
}
