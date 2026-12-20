/**
 * HUD size, DAS style: full size on a 1920x1080 window, scaled with the window (never below 60%),
 * and also shrunk (down to 45%) when the action bar wouldn't fit in the space Foundry leaves it.
 * The "HUD size" setting multiplies the result.
 */
import { setting } from "./settings.mjs";

const root = () => document.documentElement;
const current = () => parseFloat(getComputedStyle(root()).getPropertyValue("--dc20ca-scale")) || 1;

export function applyScale() {
  const fit = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
  let auto = Math.min(1.5, Math.max(0.6, fit));
  const user = (Number(setting("hudSize")) || 100) / 100;
  // Room check: the bar's width at scale 1 against the width of its container.
  const bar = document.getElementById("dc20ca-bar");
  if (bar && !bar.hidden && bar.parentElement) {
    const natural = bar.getBoundingClientRect().width / current();
    const room = bar.parentElement.clientWidth - 12;
    if (natural > 0 && room > 0) auto = Math.min(auto, Math.max(0.45, room / (natural * user)));
  }
  const value = (Math.round(auto * user * 100) / 100).toString();
  if (root().style.getPropertyValue("--dc20ca-scale") !== value) root().style.setProperty("--dc20ca-scale", value);
}

export function initScale() {
  applyScale();
  window.addEventListener("resize", foundry.utils.debounce(applyScale, 100));
}
