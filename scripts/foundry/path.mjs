/**
 * Path preview while you plan a move in combat, like DAS: the squares are green while your Move Points
 * cover them, yellow where the move starts costing AP, red where you can't pay; a tag under the end of
 * the path says what it costs and warns who would get an Opportunity Attack.
 * Wraps three methods of Foundry's token ruler and calls the original every time, so other modules'
 * ruler changes keep working.
 */
import { t } from "../constants.mjs";
import { moveBudget } from "../rules/index.mjs";
import { setting } from "./settings.mjs";
import * as dc20 from "./dc20.mjs";
import { opportunityAttackers } from "./reactions.mjs";

const COLORS = { ok: 0x3fae4a, ap: 0xd4a72c, over: 0xb3232b };
let tag = null;
let owner = null;   // the ruler that drew the tag: only it may hide it

const active = doc => setting("movePreview") && game.combat?.started && doc?.actor?.isOwner
  && game.combat.combatants.some(c => c.tokenId === doc.id);

/** The planned (not yet moved) part of the cost up to this waypoint. */
function plannedCost(waypoint) {
  let first = waypoint;
  while (first.previous && first.previous.stage === "planned") first = first.previous;
  return (waypoint.measurement?.cost ?? 0) - (first.measurement?.cost ?? 0);
}

function hideTag(ruler) {
  if (tag && (!ruler || ruler === owner)) { tag.hidden = true; owner = null; }
}

function showTag(ruler, planned) {
  const doc = ruler.token.document;
  const end = planned.at(-1);
  const cost = doc.measureMovementPath(planned).cost;
  const budget = moveBudget({ cost, ...ruler._dc20ca });
  const lines = [];
  if (budget.state === "ok") lines.push(t("Move.ok", { n: budget.left }));
  else if (budget.state === "ap") lines.push(t("Move.ap", { ap: budget.ap, n: budget.left }));
  else if (budget.state === "over") lines.push(t("Move.over"));
  const oa = opportunityAttackers(doc, { x: end.x, y: end.y });
  if (oa.length) lines.push(`<span class="oa"><i class="fa-solid fa-triangle-exclamation"></i> ${foundry.utils.escapeHTML(t("Move.oa", { names: oa.join(", ") }))}</span>`);
  if (!lines.length) return hideTag(ruler);
  if (!tag) {
    tag = Object.assign(document.createElement("div"), { id: "dc20ca-move-tag" });
    document.body.append(tag);
  }
  const at = canvas.clientCoordinatesFromCanvas({ x: end.x + ruler.token.w / 2, y: end.y + ruler.token.h });
  tag.dataset.state = budget.state;
  tag.innerHTML = lines.join("<br>");
  tag.style.left = `${at.x}px`;
  tag.style.top = `${at.y + 34}px`;
  tag.hidden = false;
  owner = ruler;
}

export function initPath() {
  const Ruler = CONFIG.Token.rulerClass;
  const proto = Ruler?.prototype;
  if (!proto?.refresh || proto.refresh._dc20ca) return;

  const refresh = proto.refresh;
  proto.refresh = function (state, ...rest) {
    const doc = this.token?.document;
    const mine = active(doc) && state?.plannedMovement?.[game.user.id];
    this._dc20ca = mine ? dc20.movementOf(doc) : null;
    const out = refresh.call(this, state, ...rest);
    try {
      const planned = mine?.foundPath ?? [];
      if (!this._dc20ca || planned.length < 2) hideTag(this);
      else showTag(this, planned);
    } catch (err) { console.warn("dc20-combat-automation | path preview", err); hideTag(this); }
    return out;
  };
  proto.refresh._dc20ca = true;

  const highlight = proto._getGridHighlightStyle;
  proto._getGridHighlightStyle = function (waypoint, offset) {
    const style = highlight.call(this, waypoint, offset);
    if (!this._dc20ca || waypoint.stage !== "planned" || waypoint.userId !== game.user.id || !(style?.alpha > 0)) return style;
    const { state } = moveBudget({ cost: plannedCost(waypoint), ...this._dc20ca });
    return COLORS[state] ? { ...style, color: COLORS[state], alpha: 0.45 } : style;
  };

  const clear = proto.clear;
  proto.clear = function (...args) { hideTag(this); return clear.apply(this, args); };
  Hooks.on("canvasTearDown", () => hideTag());
}
