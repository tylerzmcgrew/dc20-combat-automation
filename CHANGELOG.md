# Changelog

## 0.1.5 (2026-12-27)
- Weapon sets: two sets of Weapons, Shields and Spell Focuses beside the action bar for characters. Click the other set or press X to swap, right-click to choose what is in each. Setting "Weapon sets on the bar" (per computer).
- The hit chance on hover now counts Flanking (+2), Half and 3/4 Cover (-2 / -5), Close Quarters, Unwieldy and the Multiple Check Penalty, by DC20's own rules, and names what applies.
- It also counts conditions and effects on the attacker and the target that give ADV, DisADV, a bonus or an automatic result, two-handed Versatile, and enhancements already switched on. What DC20 asks about when rolling (e.g. Unseen) is listed with a question mark, not counted.
- Custom tab: Shift + right-click any action on the bar to put it on the character's own Custom tab, first in the row; the same again takes it off. Keys 1-0 work there too.
- HUD colours: Gold, Steel, Violet, Forest or Crimson (setting "HUD colours", per computer).
- Settings window with tabs (Automation, Reactions, Action bar, Targeting, Turns): one "Open settings" button in Foundry's settings replaces the long list. Players see only what is theirs to change.
- The hit chance next to the cursor stays on the screen near its edges.
- Maneuvers on attacks: while you pick a target, the banner lists the maneuvers and enhancements the attack can use, with their cost. Click to add, right-click to take off; the hit chance and range follow, DC20 charges for them as usual, and Esc switches them off again. Setting "Maneuvers while targeting" (per computer).

## 0.1.4 (2026-12-20)
- Your turn: your token is selected and the view centres on it (GM: NPC turns by default; settings "Jump to my token on my turn" and "GM: jump to the token whose turn it is").
- Creature Health for players on the turn order strip shown as DC20's state (Hurt, Bloodied, Well-Bloodied, Down) by default; GM setting for exact numbers or nothing.
- Right-click a portrait (bar, party, strip) to damage or heal, using DC20's own damage and healing.
- Action bar fades to a set opacity when not hovered (setting, default 60%), fully visible on your turn.

## 0.1.3 (2026-12-20)
- Basic actions block beside the action bar, on every tab: Dodge, Disengage, Hide, Help, Grapple, Shove, Disarm, Object (Alt-click for Full Dodge / Full Disengage). Setting "Basic actions on the bar" (per computer).
- Hide and Search no longer ask you to pick a target first.
- The HUD also shrinks (down to 45%) when the bar wouldn't fit in the space Foundry leaves it, e.g. on small windows.

## 0.1.2 (2026-12-19)
- Reaction windows: a **Roll window** button on each option opens DC20's roll window, so you can spend extra AP (ADV) or SP (Maneuvers, enhancements) on a Reaction.
- Opportunity Attacks are also offered when a creature in your reach takes the Object Action, draws a Weapon or Spell Focus, or picks an item up.
- Parry, Brace and other "you're attacked" Reactions, and Spell Duel, are now asked before the result is known: the windows open while the dice roll, and the card's numbers are blurred for players until everyone has answered.
- Monster damage in Reaction windows shows the number instead of "@sdmg".

## 0.1.1 (2026-12-19)
- Bigger HUD, sized like DAS: full size at 1920×1080 (160 px portrait, 52 px slots, 128 px End Turn, larger turn cards and party portraits), scaled to the window, never below 60%. New "HUD size" setting (per computer). Action bar has 10 slots per row; tooltips grow with it.

## 0.1.0 (2026-12-19)
- First version: automatic damage, healing, Save requests, conditions and effects from roll cards; Reaction prompts (Opportunity Attack, Spell Duel, Parry, Brace, Side Step, Protect, Endure, Absorb Elements and similar); one Sustained effect outside combat.
- Reaction timing: moves are held for Opportunity Attacks (with an attack picker), Spell Duel opens pre-filled and stops the spell's results, and a card's results wait for Reactions and are worked out again if one was used.
- Action bar for the controlled token (tabs, resources, greyed-out actions with reasons) and click-to-target mode with hit chance, range line and banner; targets released after the roll and at turn change.
- DAS-style interface: restyled action bar (Health ring, AP pips, number keys, End Turn, reasons in tooltips), initiative strip, party portraits, floating text over tokens, click an enemy to attack.
- DAS-style Reaction windows: one window per creature with a button per option, countdown, one at a time, hourglass for everyone else; Reactions roll straight away.
- Opportunity Attack hold uses Foundry 14's preMoveToken hook (fixes a stuck move) and refunds DC20 Move Points, so a held move is charged once.
- Reaction windows and the action bar's tooltips say what each option does (bonus, damage, the Reaction's effect), with the full text to open in the window (adds 10 seconds once).
- Reaction window timeout now defaults to 30 seconds.
- Works alongside Dice So Nice (waits for the dice), DC20 V0.10.5 Token Improvements (NPC Stamina / Mana pools, no Grit chip; its damage scaling is applied), Carousel Combat Tracker (initiative strip steps aside), Pazindor's Token Hotbar (keys 1-0 go only to the action bar) and Sephral's Token Tooltips (badge on the other side).
- Movement preview in combat: path coloured by Move Points / AP cost, with an Opportunity Attack warning.
- The GM sees who is deciding on a Reaction and can Skip their window.
- Effects whose duration runs out end on their own when dc20rpg would leave them (no "On expiry" set).
- DC20 rules as a separate, tested layer with no Foundry code.
