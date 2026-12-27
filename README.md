# DC20 Combat Automation

**0.1.0 (not released yet)** · Foundry VTT V13 / V14 · DC20 system **0.10.7.1**

A Foundry VTT module for the **DC20 RPG** system (`dc20rpg`) that takes the clicking out of combat, in the spirit of the automation modules for D&D 5e. The DC20 system already works out hits against PD and AD, Heavy and Brutal Hits, damage reduction and AP costs; this module applies the results and asks about Reactions.

## Features

- **Apply results automatically.** When a roll card has targets, the GM's client applies damage to targets that were Hit, healing, and conditions and effects, without clicking each button. The DC20 card still shows everything, and the system's HP change message keeps its **Revert** button for undo.
- **Saves.** Each target gets its Save request straight away. When the Save comes back, a failed Save applies the conditions and effects (and Failure (5) ones only when it failed by 5). Save-only spells wait for the Save before damage.
- **Dynamic Attack Saves.** Damage from the Attack lands right away; effects wait for the Save. A Miss imposes nothing.
- **Action bar, DAS / BG3 style.** For the token you control: a round portrait with a Health ring, gold AP pips and MP / SP / Grit, a two-row grid of 20 actions with their AP cost and number keys, pill tabs (Attacks, Spells, Maneuvers, Actions, Features, Items, Reactions) and an End Turn button. The tooltip also says in a line what the action does. Actions you can't take are greyed out, and the tooltip says why ("It is not your turn.", "Not enough AP (0/1)") along with cost, range, bonus and damage. Click to use, Shift-click to quick-roll, right-click to open the item, keys 1-0 to use. It replaces Foundry's macro bar while it shows. Beside the grid, on every tab, a **basic actions** block: Dodge, Disengage, Hide, Help, Grapple, Shove, Disarm and Object, using DC20's own actions (Alt-click Dodge or Disengage for Full Dodge / Full Disengage; Grapple, Shove and Disarm ask for a target, Hide doesn't). Like DAS, the bar, initiative strip and party portraits are full size on a 1920×1080 window and shrink or grow with the window (never below 60%, or smaller still if the bar wouldn't otherwise fit beside Foundry's own panels); **HUD size** in the settings makes them bigger or smaller on your computer.
- **Initiative strip and party portraits.** In combat the turn order runs across the top as portrait cards (sides in colour, the active one lit, the defeated greyed with a skull, Round number, turn buttons). Player characters on the scene sit down the left with a Health bar and AP pips; click one to select it and pan to it. Players see creatures' Health on the strip as DC20's state (Hurt, Bloodied, Well-Bloodied, Down) as a red veil and in the tooltip, never the numbers (or exact numbers, or nothing: a GM setting).
- **Your turn.** When your character's turn starts, its token is selected and the view centres on it (the GM gets the same for NPC turns; settings). The action bar fades when the mouse is elsewhere, but stays fully visible on your turn.
- **Damage or heal from a portrait.** Right-click a portrait (action bar, party, turn order strip) to type an amount and Damage or Heal, through DC20's own rules (Temp HP first, max HP). The GM can do any creature, players their own.
- **Custom tab.** Shift + right-click any action on the bar to put it on a Custom tab of your own, in the order you add them (keys 1-0 work there); do it again to take it off. It is saved on the character, so it follows them to any computer. **HUD colours** in the settings picks Gold, Steel, Violet, Forest or Crimson.
- **Maneuvers on attacks.** While you pick a target, the banner lists the maneuvers and enhancements the attack can use, with their cost. Click to add one (repeatable ones add up), right-click to take it off; ones you can't pay for are greyed out. The hit chance and range follow, and DC20 charges for them when you roll.
- **Weapon sets.** Characters with two or more Weapons, Shields or Spell Focuses get two sets beside the grid, like BG3: click the other set or press X to put one away and take out the other. Right-click to choose what is in each. It uses DC20's own equipment slots, so Cumbersome still costs 1 AP to draw or stow, Reload weapons are unloaded when put away, and drawing still triggers Opportunity Attacks (once per swap).
- **Click to target.** Use an attack or spell with no target picked and the cursor waits for you to click targets. A banner says how many to pick; hovering a token shows your chance to hit its PD or AD (and Heavy / Brutal odds) and a line to it: green in range, yellow at long range (Disadvantage), red out of range. The chance counts Flanking, Cover, Close Quarters, Unwieldy, the Multiple Check Penalty, and conditions and effects that give ADV, DisADV or a bonus, and says which apply. Anything DC20 asks you about when you roll (such as whether a target is unseen) is listed with a question mark and not counted. Esc or right-click cancels. Targets are released after your roll card is posted and when the turn changes.
- **Click an enemy to attack.** On your turn, with your token selected, hovering an enemy shows the attack a click would make (best melee attack in reach, else ranged) and its hit chance; clicking makes it.
- **Reaction windows, DAS style.** In combat, when a Reaction's trigger happens, the creature's owner gets a window: "Bandit leaves your reach. React?", a line on what each option does (its bonus and damage, or what the Reaction does, with **Full text** to read all of it; opening it adds 10 seconds), one button per thing it can do (each melee attack for an Opportunity Attack, Parry, Protect...), **Do not react**, and a countdown bar (it resolves as Do not react when time runs out). Windows open one at a time. Everyone else sees an hourglass, "Waiting for Harriet's Reaction…", and the GM also sees what for. Picking an attack or Reaction rolls it straight away (can be switched off); its **Roll window** button opens DC20's roll window instead, so you can spend more AP (ADV) or SP (Maneuvers, enhancements) on a Reaction, as the rules allow; Spell Duel opens DC20's duel box filled in. NPC prompts, and prompts for offline players, go to the GM. Works for:
  - Opportunity Attack (an enemy leaves your Melee Range, counting weapon Reach, or, while in it, takes the Object Action, draws a Weapon or Spell Focus, or picks an item up on its turn)
  - Spell Duel (any spell is cast with you within 5 Spaces of the caster or a target; you need as much AP as the spell costs)
  - Parry and Brace (an ally in range is attacked against PD / AD), Side Step, Protect, Endure, Absorb Elements, and any Reaction whose Trigger reads like those.

  A creature only gets a prompt if it can see the trigger, isn't Incapacitated and has the AP (or Reaction Points, for Epic and Legendary monsters). How the timing works:
  - **Opportunity Attack:** the move waits while the window is open, so the attack happens before the enemy leaves Reach; then the move finishes. DC20's Move Points are only charged once.
  - **Spell Duel:** if a duel is fought, the spell's results are not applied; the GM gets a note to settle it.
  - **Other Reactions:** results from the triggering card wait until everyone has answered. Windows for Reactions to being attacked (Parry, Brace...) and Spell Duel open while the dice are still rolling, and the card's numbers are blurred for players until they're answered: DC20 says you choose these before you know the result. "When hit" Reactions (Protect...) come after. If a Reaction was used (Parry, say), the card is worked out again first, so the higher Defense counts.
  - A Reaction counts as used only when its roll card is posted.
- **Floating text.** Rolls, Hit / Heavy / Brutal / Critical / Miss, damage and healing, conditions gained and lost, and "Reaction used" rise over the tokens, on every screen.
- **Movement preview.** In combat, while you plan a move, the squares turn green while your Move Points cover them, yellow where the move starts costing AP, and red where you can't pay. A tag at the end of the path says what's left ("+1 AP · then 1 Move Points left") and warns who would get an Opportunity Attack ("Opportunity Attack: Bandit").
- **GM view of open Reaction windows.** The GM sees each "Waiting for …'s Reaction" with what it's for and a **Skip** button, which closes that player's window as "Do not react" (handy when someone has stepped away).
- **Effects end when their time is up.** dc20rpg only removes an expired effect when its "On expiry" is set. With this on, an expired effect with nothing set is removed too, and the GM gets a note in chat.
- **Sustain.** Outside of Combat a creature can only Sustain 1 effect: starting a second ends the first. (DC20 already charges 1 AP per turn and ends Sustained effects on Dazed.)

Every part can be switched off in **Configure Settings → DC20 Combat Automation → Open settings**, a window with tabs for Automation, Reactions, Action bar, Targeting and Turns (the interface parts per computer).

## Works with your other modules

- **Dice So Nice:** results, floating text and Reaction windows wait until the dice have landed, so nothing gives the roll away.
- **DC20 V0.10.5 Token Improvements:** its level damage scaling is in the damage that gets applied; NPC Stamina and Mana pools show on the bar and count for costs; Grit isn't shown where it's replaced by Saving Throw Points.
- **Carousel Combat Tracker:** it already shows the turn order across the top, so this module's initiative strip stays hidden while it's on (the targeting banner moves below it).
- **Pazindor's Token Hotbar:** the action bar takes its place while it shows, and keys 1-0 go to the action bar only. Turn the action bar off (per computer) to use Pazindor's bar instead.
- **Sephral's Token Tooltips:** the hit-chance badge sits on the other side of the cursor from its tooltip.
- **DC20 Individual Initiative:** its Initiate, Delay and Tempo Shift maneuvers are left to it (no Reaction windows for those).

The look and flow follow Darshyne's DAS modules for D&D 5e; no DAS code is used.

## Install

In Foundry's **Add-on Modules** tab, choose **Install Module** and paste this into **Manifest URL**:

```
https://github.com/tylerzmcgrew/dc20-combat-automation/releases/latest/download/module.json
```

## How it's built

The DC20 rules live in `scripts/rules/` as plain JavaScript with no Foundry code at all: hits and Heavy/Brutal Hits, damage with Resistances, Vulnerabilities and DR, Saves and degrees of failure, conditions and stacking, AP and Reaction Points, Reaction triggers, Sustain, and the planner that decides what a roll card should apply. A test checks that nothing there touches Foundry.

`scripts/foundry/dc20.mjs` is the only file that knows how the DC20 system stores its data. When DC20 0.11 arrives, that file (and maybe the hooks next to it) is what changes; the rules and their tests stay.

Rules are from DC20 0.10.5, as shipped in the dc20rpg 0.10.7.1 Rules compendium.

### Tests

```bash
./test.sh
```

Uses `node` if it's installed, otherwise Foundry's own runtime (set `FOUNDRY_BIN` to the `foundryvtt` binary if it isn't found).

## License

MIT. All code is written for this module; it ships no art.
