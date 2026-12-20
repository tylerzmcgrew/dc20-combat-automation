/**
 * Distances on the grid, in Spaces, between creatures of any size. No Foundry here: the Foundry layer
 * passes boxes in grid cells ({x, y, w, h}, x/y = top-left cell).
 * Each diagonal counts as 1 Space (DC20's default), so this is the gap between the boxes plus 1:
 * creatures side by side (or corner to corner) are 1 Space apart, which is Melee Range.
 */
export function spacesBetween(a, b) {
  const gapX = Math.max(0, b.x - (a.x + a.w), a.x - (b.x + b.w));
  const gapY = Math.max(0, b.y - (a.y + a.h), a.y - (b.y + b.h));
  return Math.max(gapX, gapY) + 1;
}

/** A creature's own Melee Range: 1 Space, plus Reach from a wielded weapon and other bonuses. */
export function meleeReach({ weaponReach = 0, bonus = 0 } = {}) {
  return 1 + Math.max(0, weaponReach) + Math.max(0, bonus);
}
