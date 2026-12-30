# Prêtty

A single-player browser game about building a fashion business. You start with a market stall, a sewing machine and £60, and grow it into a fashion house.

**Loop:** thrift a piece → repair or redesign it in the studio → price it and hang it in the shop → open the shop to end the day → grow.

## How to run

Double-click `index.html`. It works offline in any modern browser, with no server, build step or install.

Progress saves to `localStorage` automatically after every action. **New game** (top right) asks before it wipes the save. If the browser blocks storage (some private windows), the game still runs but shows a notice that it can't save.

Keyboard: `1` `2` `3` switch screens, `Tab` moves through controls, `Esc` closes dialogs. **Help** replays the tutorial.

## Files

| File | What it does |
| --- | --- |
| `index.html` | Page shell; loads the scripts in order |
| `style.css` | All styling |
| `js/data.js` | **All content and balance numbers** |
| `js/rules.js` | Pricing, style scores, shoppers, day cycle. No page code, so it also runs in Node |
| `js/state.js` | Creating, saving, loading and migrating the game state |
| `js/draw.js` | Draws garments (and shoppers, icons) as layered SVG |
| `js/ui.js` | Screens, input, tutorial, dialogs |
| `tools/simulate.js` | Balance simulator (bots play the real rules) |

Scripts are classic `<script>` tags (no modules, no `fetch`), so the game works from `file://`.

## Adding content (only `js/data.js`)

Everything players can choose lives in `TE_DATA.options`. Every option has the same fields:

| Field | Meaning |
| --- | --- |
| `id` | Unique key, saved in save files. Don't rename one that's already in use. |
| `name` | Label in the game |
| `style` | Points toward `classic`, `romantic`, `street`, `bold`, e.g. `{ bold: 2, street: 1 }` |
| `cost` | £ to change a piece to this option in the studio (prints and trims also add it when sewing) |
| `value` | £ added to a piece's base value |
| `unlock` | Shop level index that unlocks it: 0 Market stall, 1 Corner shop, 2 Boutique, 3 Fashion house. Leave it out to have it from the start |
| `weight` | How often thrifted pieces have it (0 = never) |

### A new fabric

```js
{ id: 'tweed', name: 'Tweed', style: { classic: 2, romantic: 1 }, valueMult: 1.5, thriftMult: 1.3,
  clothPrice: 9, texture: 'speckle', sheen: 0, depth: 0.3, weight: 1, unlock: 1 },
```

* `valueMult` multiplies a garment's base value; `thriftMult` multiplies its thrift price.
* `clothPrice` is the remnant-bin price per unit.
* `texture` is one of `plain`, `twill`, `slub`, `speckle`, `sheen`, `pile`.
* `sheen` (highlight) and `depth` (edge shadow) range from 0 to 1.
* Add `luxury: true` to make the fabric more common on rare designer finds.

### A new colour

```js
{ id: 'teal', name: 'Teal', hex: '#1f8a8a', style: { bold: 1, street: 1 }, cost: 5, unlock: 1 },
```

Prints automatically pick a contrasting ink. New colours also appear in the custom-print palette.

### A new trim or print

Trims and prints need a `draw` key that reuses one of the existing drawings, so the name, style and price can be new:

```js
{ id: 'pearls', name: 'Pearls', draw: 'beads', style: { classic: 2, romantic: 2 }, cost: 9, value: 12, unlock: 2 },
{ id: 'pinstripe', name: 'Pinstripe', draw: 'stripes', style: { classic: 3 }, cost: 6, value: 4, unlock: 1 },
```

Trim drawings: `none`, `buttons`, `lace`, `patches`, `beads`, `fringe`, `belt`, `sash` (belt and sash sit at the garment's waist).
Print drawings: `none`, `stripes`, `dots`, `check`, `floral`, `custom`.

Necklines, sleeves, lengths and fits change the garment's outline in `draw.js`, so new ones need drawing code. Their names, styles, costs and unlocks are still edited in `data.js`.

### Other content in `data.js`

* `types`: garments, with base value, thrift price range, cloth needed, which shape options apply, and names per length.
* `flaws`: repair cost, how much value each flaw costs, cloth lost when taking a piece apart.
* `rarities`: collector multipliers and odds.
* `customers`: shopper types, the styles they want, budgets, favourite garment types, `lovesRarity` and `minLevel`.
* `trends`: one main style plus detail tags (`type`, `fabric`, `color`, `print`, `trim`, `length`, `fit`, `sleeves`, ...).
* `levels`: rail spaces, shoppers, rent, budget multiplier, upgrade cost, reputation needed, and awning colours.
* `quotes`: shopper lines. `{price}`, `{style}` and `{flaw}` are filled in by the game.
* `tutorial`: first-day steps.

## Balance: where to start

These are the most useful numbers in `TE_DATA.balance` and `levels`:

1. **`levels[].upgradeCost` and `repNeeded`.** The pace of the whole game. Raise them for a slower climb.
2. **`levels[].rent`.** The pressure. Higher rent makes upgrading too early a real mistake.
3. **`customers[].budget` and `levels[].budgetMult`.** What shoppers can pay. Too low and the rail clogs; too high and pricing doesn't matter.
4. **`wtpBase` and `wtpPerMatch`.** How much shoppers pay over the estimate for a good match, i.e. how much good styling pays off.
5. **`types[].thriftPrice` and `baseValue`.** The margin on each flip.
6. **`alterPenalty` and `rarities[].collectorMult`.** How painful it is to alter vintage and designer pieces.
7. **`trendStyleBonus` and `trendTagBonus`.** How much following the trend pays.
8. **`repSoftCap`.** How quickly reputation gains taper off near the top.

After changing numbers, run the simulator (Node 18+):

```
node tools/simulate.js            # 200 runs x 30 days, plus one run day by day
node tools/simulate.js 45 500     # 45 days, 500 runs
node tools/simulate.js 30 300 --stalled   # show a sensible run that never left the stall
```

It plays a **sensible** bot (inspects, haggles, repairs, redesigns toward the trend, prices at the estimate and marks down slow sellers) and a **careless** bot (buys anything, never repairs, prices 20% high). With the current numbers, over 30 days:

* The sensible bot reaches the Corner shop around day 6, the Boutique around day 16 and the Fashion house around day 28. It is never in debt.
* The careless bot is in debt in about half the runs, and about four in five runs are still at the Market stall or Corner shop on day 30.

## Rules in brief

* **Thrift:** 6 random pieces each day; you start with £60 and 8 hours a day. Inspecting (1h) shows the rarity; buying also shows it. You can haggle once per piece: 55% chance of 25% off, otherwise the price rises 10%.
* **Studio:** repairing a flaw costs money and 1h; a redesign costs the sum of the changed options and 1h. Taking a piece apart gives cloth; sewing an original uses cloth, money and 2h. Each altered property on a vintage or designer piece removes 40% of its collector premium. Repairs don't, and restoring the original design brings it back.
* **Value:** base × style focus (pieces with one clear style are worth more) × flaws × collector premium × trend × handmade bonus.
* **Shoppers:** each one compares their wanted styles with every piece on the rail. They buy the best match they can afford and think is worth the price. Otherwise they say why not.
* **Day end:** sales, rent, profit and reputation. A new trend arrives every 5 days. Three days in debt at a bigger shop moves you back down a level.
* **Never stuck:** if you have no stock, can't sew anything and can't afford the cheapest thrift piece, a neighbour drops off a piece.

## Prepared for later

The code is ready for these features, but they aren't built yet:

* **Time Traveler eras:** options can use `unlock: { era: 'roaring20s' }` (with or without `level`). `TE_DATA.eras` and `state.eras.unlocked` are in place, and `isUnlocked` / `unlockText` already handle eras.
* **Fashion House staff and collections:** `TE_DATA.staff`, plus `state.staff` and `state.collections` in the save.
* **Runway Rivals:** `TE_DATA.rivals` and `state.rivals`. `TE_Rules.styleScores()` / `styleShares()` give each piece's style profile for battles.
* **Hooks:** `TE_Rules.on('value' | 'match' | 'dayStart', fn)` lets a new feature change values, shopper matches or the start of each day without editing the core rules.
* **Save versioning:** `TE_State.migrate()` fills in missing fields and repairs garments that point at content removed from `data.js`.
