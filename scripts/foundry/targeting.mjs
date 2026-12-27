/**
 * Click-to-target mode. Using an action that needs targets, with none picked, waits for clicks on the map:
 * a banner says what to pick, hovering a token shows the hit chance and a line to it (green in range,
 * yellow long range, red out of range), Esc or right-click cancels. Once enough targets are picked,
 * DC20's own roll dialog opens. Targets are released after the roll and when the turn changes.
 *
 * The banner also lists the attack's maneuvers and enhancements: click one to add it (right-click takes it off), and
 * the hit chance follows. DC20 charges for them and switches them off after the roll; cancelling switches them off here.
 *
 * On your turn, with your token selected, hovering an enemy shows the attack a click would make (best melee
 * attack in reach, else ranged) with its hit chance, and clicking the enemy makes that attack.
 */
import { MODULE_ID, t } from "../constants.mjs";
import { hitChance, rangeBand, targetsNeeded, spacesBetween, enhancementChips } from "../rules/index.mjs";
import { setting } from "./settings.mjs";
import * as dc20 from "./dc20.mjs";
import { tooltipSide } from "./compat.mjs";

let mode = null;   // {token, item, data, need, picked:Set<string>, quick, hover, banner, badge, line, changed:Set<string>}

const box = tk => ({ x: tk.document.x / canvas.grid.size, y: tk.document.y / canvas.grid.size, w: tk.document.width, h: tk.document.height });

export const isTargeting = () => !!mode;

/** Use an item from the bar: target first when it needs targets and none are picked. */
export async function useItem(token, item, event = {}) {
  const data = dc20.barItemOf(item);
  const need = targetsNeeded(data);
  const quick = !!event.shiftKey;
  await cancel();
  if (!need || !setting("targetingMode") || game.user.targets.size >= need || !canvas.ready || !token) {
    return dc20.rollItem(item, quick);
  }
  start(token, item, data, need, quick);
}

/** What hovering `target` would mean: range band and, for attacks, hit odds. */
export function preview(token, item, target, data = dc20.aimedItemOf(item)) {
  const distance = spacesBetween(box(token), box(target));
  const band = rangeBand({ distance, rangeType: data.rangeType, ...data.ranges });
  const out = { distance, band };
  if (data.defense && target.actor) {
    const defense = dc20.defenseValue(target.actor, data.defense);
    out.defense = defense;
    out.mods = [...dc20.attackPosition(token, item, target, box), ...dc20.attackEffects(item, target, distance)];
    const counted = out.mods.filter(m => !m.ask);
    const sum = key => counted.reduce((n, m) => n + (m[key] ?? 0), 0);
    out.odds = hitChance({
      bonus: data.bonus + sum("mod"), defense, adv: sum("adv"), dis: sum("dis") + (band === "long" && dc20.longRangeHurts(item) ? 1 : 0),
      autoFail: band === "out" || counted.some(m => m.autoFail), autoCrit: counted.some(m => m.autoCrit)
    });
  }
  return out;
}

function start(token, item, data, need, quick) {
  canvas.tokens.setTargets?.([]) ?? game.user.targets.forEach(tk => tk.setTarget(false, { releaseOthers: false }));
  const banner = document.createElement("div");
  banner.className = "dc20ca-banner";
  const badge = document.createElement("div");
  badge.className = "dc20ca-badge";
  badge.hidden = true;
  document.body.append(banner, badge);
  const line = new PIXI.Graphics();
  (canvas.controls ?? canvas.stage).addChild(line);
  mode = { token, item, data: dc20.aimedItemOf(item), need, picked: new Set(), quick, hover: null, banner, badge, line, changed: new Set() };
  banner.addEventListener("click", onChip);
  banner.addEventListener("contextmenu", onChip);
  document.body.classList.add("dc20ca-targeting");
  document.addEventListener("pointermove", onMove, true);
  document.addEventListener("pointerdown", onDown, true);
  document.addEventListener("contextmenu", onContext, true);
  document.addEventListener("keydown", onKey, true);
  updateBanner();
}

/** Stop targeting. Enhancements picked here are switched off again, unless the attack is about to be rolled. */
export function cancel({ rolling = false } = {}) {
  if (!mode) return;
  const dropped = rolling ? null : dropEnhancements(mode);
  document.removeEventListener("pointermove", onMove, true);
  document.removeEventListener("pointerdown", onDown, true);
  document.removeEventListener("contextmenu", onContext, true);
  document.removeEventListener("keydown", onKey, true);
  mode.banner.remove();
  mode.badge.remove();
  mode.line.destroy();
  document.body.classList.remove("dc20ca-targeting");
  mode = null;
  return dropped;
}

function updateBanner() {
  mode.banner.innerHTML = `<img src="${mode.data.img}" alt=""> <strong>${foundry.utils.escapeHTML(mode.data.name)}</strong>: `
    + t("PickTargets", { n: mode.need, picked: mode.picked.size }) + ` <span class="hint">${t("PickHint")}</span>${chipsHTML()}`;
}

const SHORT = { ap: "AP", stamina: "SP", mana: "MP", grit: "Grit", health: "HP" };

function chipsHTML() {
  if (!setting("targetingManeuvers")) return "";
  const { token, item } = mode, res = dc20.resourcesOf(token.actor);
  const chips = enhancementChips(dc20.enhancementsOf(item), mode.data.costs, Object.fromEntries(Object.entries(res).map(([k, v]) => [k, v.value])),
    { noAP: dc20.cannotSpendAP(token.actor) });
  if (!chips.length) return "";
  const esc = s => foundry.utils.escapeHTML(String(s));
  return `<div class="chips">${chips.map(c => {
    const cost = Object.entries(c.costs).filter(([, v]) => v).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${v < 0 ? `−${-v}` : v} ${SHORT[k]}`).join(", ");
    const what = foundry.utils.escapeHTML(Object.assign(document.createElement("div"), { innerHTML: c.description }).textContent.trim().slice(0, 300));
    const tip = [`<strong>${esc(c.name)}</strong>${c.source ? ` · ${esc(c.source)}` : ""}`, what, `<em class="dc20ca-hint">${t("ChipHint")}</em>`].filter(Boolean).join("<br>");
    return `<button type="button" class="chip ${c.on ? "on" : ""}" data-enh="${esc(c.key)}" aria-pressed="${c.on}" ${c.on || c.canAdd ? "" : "disabled"}
      data-tooltip="${esc(tip)}" data-tooltip-direction="DOWN" data-tooltip-class="dc20ca-tip">${esc(c.name)}${c.number > 1 ? ` ×${c.number}` : ""}${cost ? ` <span class="cost">${cost}</span>` : ""}</button>`;
  }).join("")}</div>`;
}

/** Click a maneuver to add it (a repeatable one adds up); click again or right-click takes it off. */
async function onChip(ev) {
  const key = ev.target.closest("[data-enh]")?.dataset.enh;
  if (!key) return;
  ev.preventDefault();
  ev.stopPropagation();
  if (!mode || mode.busy) return;
  const m = mode;
  const e = dc20.enhancementsOf(m.item).find(x => x.key === key);
  if (!e) return;
  const off = ev.type === "contextmenu" || (e.number && !e.repeatable);
  if (off && !e.number) return;
  m.busy = true;
  m.changed.add(key);
  try { await (off ? e.down() : e.up()); } finally { m.busy = false; }
  if (mode !== m) return m.rolled ? undefined : dropEnhancements(m);   // cancelled while DC20 was saving it
  m.data = dc20.aimedItemOf(m.item);
  updateBanner();
}

async function dropEnhancements(m) {
  for (const e of dc20.enhancementsOf(m.item)) if (m.changed.has(e.key) && e.number) await e.reset();
}

const onBoard = ev => ev.target?.id === "board" || ev.target?.closest?.("#board");

function tokenAt(ev) {
  const pt = canvas.canvasCoordinatesFromClient({ x: ev.clientX, y: ev.clientY });
  const hits = canvas.tokens.placeables.filter(tk => tk.visible && tk.actor && tk.bounds.contains(pt.x, pt.y));
  return hits.at(-1) ?? null;
}

function onMove(ev) {
  if (!mode) return;
  const target = onBoard(ev) ? tokenAt(ev) : null;
  mode.hover = target;
  mode.line.clear();
  if (!target || target.id === mode.token.id) { mode.badge.hidden = true; return; }
  const p = preview(mode.token, mode.item, target, mode.data);
  const color = { in: 0x3fb950, long: 0xd29922, out: 0xf85149 }[p.band];
  mode.line.lineStyle(4, color, 0.9).moveTo(mode.token.center.x, mode.token.center.y).lineTo(target.center.x, target.center.y);
  mode.badge.innerHTML = badgeHTML(p, target);
  mode.badge.className = `dc20ca-badge ${p.band}`;
  placeBadge(mode.badge, ev);
  mode.badge.hidden = false;
}

/** "Flanked +2", "Close Quarters DisADV", and "Unseen DisADV?" for what DC20 will ask about when rolling */
function modText(m) {
  const name = m.key ? t(`Position.${m.key}`) : foundry.utils.escapeHTML(m.label);
  const level = (key, n) => `${t(key)}${n > 1 ? ` ×${n}` : ""}`;
  const parts = [m.mod && (m.mod > 0 ? `+${m.mod}` : `−${-m.mod}`), m.formula && foundry.utils.escapeHTML(m.formula),
    m.adv && level("ADV", m.adv), m.dis && level("DisADV", m.dis), m.autoFail && t("AutoMiss"), m.autoCrit && t("AutoCrit")].filter(Boolean);
  return `${name} ${parts.join(" ")}${m.ask ? "?" : ""}`.trim();
}

function badgeHTML(p, target, data = mode?.data) {
  const pct = x => `${Math.round(x * 100)}%`;
  const rows = [`${foundry.utils.escapeHTML(target.name)}`];
  const show = setting("hitChance");
  if (p.odds && (show === "all" || (show === "gm" && game.user.isGM))) {
    rows.push(`<span class="big">${pct(p.odds.hit)}</span> ${t("ToHit")}`
      + (game.user.isGM ? ` <span class="dim">(${data.defense === "area" ? "AD" : "PD"} ${p.defense})</span>` : ""));
    if (p.mods?.length && p.band !== "out") rows.push(`<span class="dim">${p.mods.map(modText).join(" · ")}</span>`);
    if (p.odds.hit > 0) rows.push(`<span class="dim">${t("HeavyBrutal", { heavy: pct(p.odds.heavy), brutal: pct(p.odds.brutal) })}</span>`);
  }
  rows.push(`${t(`Band.${p.band}`)} <span class="dim">· ${(p.distance === 1 ? t("Space") : t("Spaces", { n: p.distance }))}</span>`);
  return rows.join("<br>");
}

function onDown(ev) {
  if (!mode || !onBoard(ev)) return;
  ev.stopPropagation();
  ev.preventDefault();
  if (ev.button === 2) return cancel();
  if (ev.button !== 0) return;
  const target = tokenAt(ev);
  if (!target || mode.busy) return;
  const on = !mode.picked.has(target.id);
  target.setTarget(on, { releaseOthers: false });
  on ? mode.picked.add(target.id) : mode.picked.delete(target.id);
  if (mode.picked.size >= mode.need) {
    const { item, quick } = mode;
    mode.rolled = true;
    cancel({ rolling: true });
    dc20.rollItem(item, quick);
  } else updateBanner();
}

function onContext(ev) {
  if (mode && onBoard(ev)) { ev.preventDefault(); ev.stopPropagation(); }
}

function onKey(ev) {
  if (mode && ev.key === "Escape") { ev.stopPropagation(); ev.preventDefault(); cancel(); }
}

function releaseTargets() {
  if (!game.user.targets.size) return;
  canvas.tokens.setTargets?.([]) ?? game.user.targets.forEach(tk => tk.setTarget(false, { releaseOthers: false }));
}

// ------------------------------------------------------------------ click an enemy to attack

let attackBadge = null;

/** Next to the cursor, on the side away from Sephral's Token Tooltips when that is on. */
function placeBadge(badge, ev) {
  const side = tooltipSide();
  badge.hidden = false;   // it needs its size to stay on the screen
  const left = side === "right" ? ev.clientX - 18 - badge.offsetWidth > 0 : ev.clientX + 18 + badge.offsetWidth > window.innerWidth;
  const up = side === "below" ? ev.clientY - 18 - badge.offsetHeight > 0 : ev.clientY + 18 + badge.offsetHeight > window.innerHeight;
  badge.style.left = `${ev.clientX + (left ? -18 : 18)}px`;
  badge.style.top = `${ev.clientY + (up ? -18 : 18)}px`;
  badge.style.transform = `translate(${left ? "-100%" : "0"}, ${up ? "-100%" : "0"})`;
}

/** Hide the hover badge (a window opened over the map, the turn changed...). */
export function hideBadges() {
  if (attackBadge) attackBadge.hidden = true;
  document.body.classList.remove("dc20ca-attack-cursor");
}

/** The attack a click on `target` would make, or null. */
function clickAttack(target) {
  if (!setting("clickToAttack") || mode || !game.combat?.started) return null;
  const me = canvas.tokens.controlled.length === 1 ? canvas.tokens.controlled[0] : null;
  if (!me?.actor?.isOwner || !target?.actor || target.id === me.id || game.combat.combatant?.tokenId !== me.id) return null;
  if (!dc20.hostileTo(me, target)) return null;
  const { melee, ranged } = dc20.basicAttackFor(me.actor);
  const inReach = melee && preview(me, melee, target).band === "in";
  const item = inReach ? melee : (ranged ?? melee);
  return item ? { me, item } : null;
}

function onHover(ev) {
  if (mode) return;
  const target = onBoard(ev) && canvas.ready ? tokenAt(ev) : null;
  const plan = target ? clickAttack(target) : null;
  document.body.classList.toggle("dc20ca-attack-cursor", !!plan);
  if (!plan) { if (attackBadge) attackBadge.hidden = true; return; }
  attackBadge ??= Object.assign(document.createElement("div"), { className: "dc20ca-badge" });
  if (!attackBadge.isConnected) document.body.append(attackBadge);
  const data = dc20.barItemOf(plan.item);
  const p = preview(plan.me, plan.item, target, data);
  attackBadge.innerHTML = `<img src="${data.img}" alt="" class="icon"> <strong>${foundry.utils.escapeHTML(data.name)}</strong><br>` + badgeHTML(p, target, data);
  attackBadge.className = `dc20ca-badge ${p.band}`;
  placeBadge(attackBadge, ev);
  attackBadge.hidden = false;
}

function onAttackClick(ev) {
  if (mode || ev.button !== 0 || !onBoard(ev) || !canvas.ready) return;
  const target = tokenAt(ev);
  const plan = target ? clickAttack(target) : null;
  if (!plan) return;
  ev.stopPropagation();
  ev.preventDefault();
  if (attackBadge) attackBadge.hidden = true;
  canvas.tokens.setTargets?.([target.id]) ?? target.setTarget(true, { releaseOthers: true });
  dc20.rollItem(plan.item, ev.shiftKey || setting("mouseQuickRoll"));
}

export function initTargeting() {
  document.addEventListener("pointermove", onHover, true);
  document.addEventListener("pointerdown", onAttackClick, true);
  Hooks.on("createChatMessage", message => {
    if (!setting("releaseTargets") || message.author?.id !== game.user.id) return;
    if (message.system?.messageType !== "roll") return;
    setTimeout(releaseTargets, 500);
  });
  Hooks.on("updateCombat", (combat, changes) => {
    if (setting("releaseTargets") && ("turn" in changes || "round" in changes)) releaseTargets();
  });
  Hooks.on("canvasTearDown", () => cancel());
  Hooks.on("updateCombat", hideBadges);
  Hooks.on("controlToken", hideBadges);
}
