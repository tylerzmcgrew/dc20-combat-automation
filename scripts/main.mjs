import { MODULE_ID, log } from "./constants.mjs";
import * as rules from "./rules/index.mjs";
import { registerSettings, registerKeys, applyTheme } from "./foundry/settings.mjs";
import { initAutoApply } from "./foundry/auto-apply.mjs";
import { initReactions } from "./foundry/reactions.mjs";
import { initSustain } from "./foundry/sustain.mjs";
import { initTargeting } from "./foundry/targeting.mjs";
import { initHud, refreshHud, swapSet } from "./foundry/hud.mjs";
import { initStrip, refreshStrip } from "./foundry/strip.mjs";
import { initFloat } from "./foundry/float.mjs";
import { initPath } from "./foundry/path.mjs";
import { initDurations } from "./foundry/durations.mjs";
import { initScale, applyScale } from "./foundry/ui-scale.mjs";
import { initTurnFocus } from "./foundry/turn-focus.mjs";
import { isActive, CAROUSEL } from "./foundry/compat.mjs";
import * as dc20 from "./foundry/dc20.mjs";

Hooks.once("init", () => {
  registerSettings();
  registerKeys();
  game.modules.get(MODULE_ID).api = { rules, dc20, refreshHud, refreshStrip, applyScale, swapSet };
});

Hooks.once("ready", () => {
  if (game.system.id !== "dc20rpg") {
    ui.notifications.warn("DC20 Combat Automation needs the DC20 system (dc20rpg).");
    return;
  }
  if (!window.DC20?.DC20Roll || !window.DC20?.DC20Target) {
    ui.notifications.error("DC20 Combat Automation: this version of the DC20 system isn't supported yet.");
    return;
  }
  initAutoApply();
  initReactions();
  initSustain();
  initTargeting();
  applyTheme();
  initHud();
  initStrip();
  initFloat();
  initPath();
  initScale();
  initDurations();
  initTurnFocus();
  // Carousel Combat Tracker's portraits sit where the targeting banner would: move it down.
  document.body.classList.toggle("dc20ca-carousel", isActive(CAROUSEL));
  log(`ready on dc20rpg ${game.system.version}`);
});
