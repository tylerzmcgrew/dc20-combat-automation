/**
 * DAS-style table furniture: the initiative strip across the top in combat (portrait cards in turn order,
 * the active one lit, the defeated marked, round number, turn buttons) and party portraits down the left
 * (Health bar and AP pips; click selects the token and pans to it).
 */
import { t } from "../constants.mjs";
import { setting } from "./settings.mjs";
import * as dc20 from "./dc20.mjs";
import { isActive, CAROUSEL } from "./compat.mjs";
import { healthTier } from "../rules/index.mjs";
import { adjustHP } from "./hp-adjust.mjs";

let strip = null;
let party = null;
const esc = s => foundry.utils.escapeHTML(String(s ?? ""));

const side = tokenDoc => ({ 1: "friendly", 0: "neutral", [-1]: "hostile", [-2]: "secret" })[tokenDoc?.disposition] ?? "neutral";

/** Players see exact Health for creatures they own or friendly ones; the GM sees everything. */
const seesHP = actor => game.user.isGM || actor?.isOwner || actor?.hasPlayerOwner || setting("enemyHealth") === "exact";

/** What a player sees of a creature's Health they can't see exactly: its DC20 state, or nothing. */
function tierOf(actor) {
  if (!actor || seesHP(actor) || setting("enemyHealth") !== "tiers") return null;
  const hp = dc20.resourcesOf(actor).health;
  return healthTier(hp.value, hp.max);
}

function hpBar(actor) {
  const hp = dc20.resourcesOf(actor).health;
  const pct = hp.max ? Math.max(0, Math.min(100, Math.round(100 * hp.value / hp.max))) : 0;
  return `<span class="hpbar"><span style="width:${pct}%"></span></span>`;
}

const isDefeated = c => c.isDefeated || (c.actor && dc20.resourcesOf(c.actor).health.value <= 0 && c.actor.type === "npc");

function renderStrip() {
  if (!strip) return;
  const combat = game.combat;
  // Carousel Combat Tracker already shows the turn order across the top: don't show two.
  const show = setting("initiativeStrip") && !isActive(CAROUSEL) && combat?.started && (!combat.scene || combat.scene.id === canvas.scene?.id);
  strip.hidden = !show;
  if (!show) return;
  const cards = combat.turns.filter(c => c.visible !== false && (!c.hidden || game.user.isGM)).map(c => {
    const active = c.id === combat.combatant?.id;
    const tokenDoc = c.token;
    const dead = isDefeated(c);
    const tier = tierOf(c.actor);
    const tip = tier ? `${esc(c.name)}<br>${t(`Tier.${tier}`)}` : esc(c.name);
    return `<a class="card ${side(tokenDoc)} ${active ? "active" : ""} ${dead ? "dead" : ""} ${c.hidden ? "hidden-c" : ""} ${tier ? `tier-${tier}` : ""}"
      data-combatant-id="${c.id}" data-tooltip="${tip}" ${["bloodied", "wellBloodied"].includes(tier) ? `data-tier-label="${t(`Tier.${tier}`)}"` : ""}>
      <img src="${esc(tokenDoc?.texture?.src ?? c.img)}" alt="">
      ${dead ? `<i class="fa-solid fa-skull"></i>` : ""}
      ${c.initiative != null ? `<span class="init">${c.initiative}</span>` : ""}
      ${c.actor && seesHP(c.actor) ? hpBar(c.actor) : ""}</a>`;
  }).join("");
  const current = combat.combatant;
  const mine = current?.isOwner;
  const gm = game.user.isGM;
  strip.innerHTML = `
    <span class="round">${t("Round", { n: combat.round })}</span>
    <div class="cards">${cards}</div>
    <span class="controls">
      ${gm ? `<a data-action="prev" data-tooltip="${t("PrevTurn")}"><i class="fa-solid fa-backward-step"></i></a>` : ""}
      ${gm || mine ? `<a data-action="next" data-tooltip="${t("EndTurn")}"><i class="fa-solid fa-forward-step"></i></a>` : ""}
      ${gm ? `<a data-action="nextRound" data-tooltip="${t("NextRound")}"><i class="fa-solid fa-forward-fast"></i></a>` : ""}
    </span>
    <div class="current">${esc(current?.name ?? "")}</div>`;
}

function onStripClick(ev) {
  const action = ev.target.closest("[data-action]")?.dataset.action;
  const combat = game.combat;
  if (action === "prev") return combat?.previousTurn();
  if (action === "next") return combat?.nextTurn();
  if (action === "nextRound") return combat?.nextRound();
  const card = ev.target.closest("[data-combatant-id]");
  if (!card) return;
  const tk = combat?.combatants.get(card.dataset.combatantId)?.token?.object;
  if (!tk) return;
  if (tk.actor?.isOwner) tk.control({ releaseOthers: true });
  canvas.animatePan({ x: tk.center.x, y: tk.center.y, duration: 250 });
}

function partyTokens() {
  return (canvas.tokens?.placeables ?? []).filter(tk => tk.actor?.type === "character" && tk.actor.hasPlayerOwner
    && (game.user.isGM || tk.actor.testUserPermission(game.user, "LIMITED")));
}

function renderParty() {
  if (!party) return;
  const tokens = setting("partyPortraits") ? partyTokens() : [];
  party.hidden = !tokens.length;
  if (!tokens.length) return;
  const controlled = new Set(canvas.tokens.controlled.map(tk => tk.id));
  const current = game.combat?.started ? game.combat.combatant?.tokenId : null;
  party.innerHTML = tokens.map(tk => {
    const res = dc20.resourcesOf(tk.actor);
    const pips = Array.from({ length: res.ap.max }, (_, i) => `<span class="pip ${i < res.ap.value ? "full" : ""}"></span>`).join("");
    return `<a class="member ${controlled.has(tk.id) ? "controlled" : ""} ${current === tk.id ? "active" : ""} ${res.health.value <= 0 ? "down" : ""}"
      data-token-id="${tk.id}" data-tooltip="${esc(tk.name)}<br>${t("HP")} ${res.health.value}/${res.health.max} · ${t("AP")} ${res.ap.value}/${res.ap.max}"
      data-tooltip-direction="RIGHT">
      <img src="${esc(tk.document.texture.src)}" alt="">${hpBar(tk.actor)}<span class="pips">${pips}</span></a>`;
  }).join("");
}

function onPartyClick(ev) {
  const el = ev.target.closest("[data-token-id]");
  const tk = el && canvas.tokens.get(el.dataset.tokenId);
  if (!tk) return;
  if (tk.actor?.isOwner) tk.control({ releaseOthers: !ev.shiftKey });
  canvas.animatePan({ x: tk.center.x, y: tk.center.y, duration: 250 });
}

const rerender = foundry.utils.debounce(() => { renderStrip(); renderParty(); }, 50);

export function initStrip() {
  strip = Object.assign(document.createElement("section"), { id: "dc20ca-strip", hidden: true });
  party = Object.assign(document.createElement("section"), { id: "dc20ca-party", hidden: true });
  document.getElementById("interface")?.append(strip, party) ?? document.body.append(strip, party);
  strip.addEventListener("click", onStripClick);
  party.addEventListener("click", onPartyClick);
  // Right-click a portrait: damage or heal it (the GM any, players their own).
  strip.addEventListener("contextmenu", ev => {
    const c = game.combat?.combatants.get(ev.target.closest("[data-combatant-id]")?.dataset.combatantId);
    if (c?.actor?.isOwner) { ev.preventDefault(); adjustHP(c.actor, c.name); }
  });
  party.addEventListener("contextmenu", ev => {
    const tk = canvas.tokens.get(ev.target.closest("[data-token-id]")?.dataset.tokenId);
    if (tk?.actor?.isOwner) { ev.preventDefault(); adjustHP(tk.actor, tk.name); }
  });
  for (const h of ["createCombat", "updateCombat", "deleteCombat", "createCombatant", "updateCombatant", "deleteCombatant",
    "updateActor", "createActiveEffect", "deleteActiveEffect", "canvasReady", "controlToken", "createToken", "deleteToken", "updateToken"]) Hooks.on(h, rerender);
  rerender();
}

export const refreshStrip = rerender;
