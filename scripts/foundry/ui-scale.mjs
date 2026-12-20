/**
 * One size for the action bar, initiative strip and party portraits, like DAS: they are drawn for a
 * 1920×1080 window and zoomed to fit the window (never below 0.6), times the "HUD size" setting.
 */
import { setting } from "./settings.mjs";

export function applyScale() {
  const fit = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
  const auto = Math.min(1.5, Math.max(0.6, fit));
  const user = (Number(setting("hudSize")) || 100) / 100;
  document.documentElement.style.setProperty("--dc20ca-scale", (Math.round(auto * user * 100) / 100).toString());
}

export function initScale() {
  applyScale();
  window.addEventListener("resize", foundry.utils.debounce(applyScale, 100));
}
