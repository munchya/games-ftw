# Midnight Kitchen: stars, pantry and recipes

## Why

A game is 20 fixed waves, and winning leads nowhere. Players should finish a game with a reason to
start another. Stage 1 gives them something to work towards; stage 2 makes every game different,
from wave 5 on. Each stage is playable, tested and published on its own, stage 1 first.

**Goals:** a win always shows what was earned and what is next; games differ in what the player
chooses, not only in numbers.

**Non-goals:** nightly order, online leaderboard, accounts, new maps, other bugs in the 20 normal waves (their health may
change, see Waves).

**Must not happen:** existing bests or the saved game get lost; maps or difficulties that are open now
get locked; the game can only be won with pantry upgrades.

## Approaches

1. **Stars and a pantry:** lasting progress. Answers "and then what", but ends once all is bought.
2. **Recipes:** most replay value, most balancing. First meant for endless only; now from wave 5 on, as
   most games never get to endless.
3. **Nightly order:** a daily habit, but thin on its own.

Picked: 1 and then 2. They complement each other: 1 leads players through the maps and difficulties,
2 is what remains afterwards.

## Stage 1: stars and pantry

### Stars

Three for each map on each difficulty, 27 in all. Awarded at the moment wave 20 is cleared; endless
play neither adds nor removes any. A star once earned stays, and the three may come from different games.

| Star | Earned by |
|---|---|
| Cake saved | Clearing wave 20 |
| Hardly a crumb | Also having at least 15 bites left, or 10 on hard, where even a good defence loses 10 to the two rats |
| House rule | Also keeping to the rule of the map |

| Map | House rule |
|---|---|
| Midnight Kitchen | Never build an Ice Cube Tray |
| Sunset Picnic | Never use a power |
| Inside the Fridge | Never have more than 12 towers at once |

Whether the rule still holds is part of the saved game. During play a small line shows the rule and
whether it is still kept.

Bests from before this change count: 20 or more waves cleared gives the first star; exactly 20 with
that many bites left also gives the second.

### Pantry

Opened from the menu and from the end screen. Costs add up to exactly 27, so everything can be bought.

| Item | Per level | Stars |
|---|---|---|
| Fuller jar | +25 crumbs at the start | 1, 1, 2 |
| Bulk prices | Powers cost 10% less | 1, 2 |
| Second kettle | Powers come back 10% faster | 1, 2 |
| Good as new | Selling returns 80%, then 90% (now 70%) | 1, 2 |
| Early bird | Starting early pays 3, then 4 crumbs per second (now 2) | 1, 3 |
| Pepper Mill | New tower | 4 |
| Coffee Pot | New tower | 6 |

- All stars can be taken back and spent differently, free, at any time.
- Purchases apply to new games. A game under way keeps what it started with, also when restored.

### New towers

- **Pepper Mill:** hits every bug within its short reach at once. Good at crossings and against
  clouds of flies, poor against shells.
- **Coffee Pot:** does not attack. Towers within its reach fire 20%, 30% or 40% faster by level.
  Several pots do not add up; the strongest counts. It does multiply with sugar and Sugar Rush.

Both have three levels with their own models and portraits, like the four towers there are. Until
bought they show in the bar as locked, with their price in stars. Webs stop both.

### Screens

Menu: each map card shows its three stars for the chosen difficulty, with the house rule spelled
out. Next to the title: stars earned of 27, and a Pantry button with the number left to spend.

End screen after a win:

```
            Cake saved!
   ★ Cake saved      ★ Hardly a crumb
   ☆ House rule: never build an Ice Cube Tray

   +2 stars. You have 3 to spend.
   [Keep going, endless]  [Pantry]  [Play again]  [Menu]
```

After a loss it shows the waves cleared and which stars are still to be had here.

## Stage 2: recipes

### Choosing

After every fifth wave, three random recipes are offered and one is picked: after waves 5, 10 and 15 in
a normal game, then on going endless after wave 20, and after 25, 30 and so on. The countdown stands still until then. The offer comes from the seed
of the game, so closing the tab does not change it. Chosen recipes show as a row of small badges.

| Recipe | Does |
|---|---|
| Burning butter | Popcorn leaves a burning patch for 2 seconds |
| Split toothpicks | Toothpicks also hit a second bug nearby |
| Brittle | Slowed bugs take 20% more damage |
| Slow burn | Chili burns on for 3 seconds |
| Bigger kettle | Boiling Kettle and Deep Freeze reach 25% wider |
| Sweet tooth | Sugar Rush lasts 3 seconds longer |
| Tip jar | 20% more crumbs from bugs |
| Another slice | 4 bites back, up to 20 |
| Long arms | 8% more range for all towers |
| Sharp knives | 10% more damage for all towers |

Each can be picked once in a game. Those not offered before come first; once all are picked, endless goes on
without a choice. Those about one kind of tower are offered only if the player has one standing, those about a power only
once it is unlocked. Recipes last for one game and are part of the saved game.

### Waves

- Bugs of waves 6 to 20 get somewhat more health, so that a normal game with three recipes is about as
  hard as it is now without. The test player finds the amount.
- Bug health grows by 8% per wave after wave 20 instead of 15%. More bugs per wave stays as it is.
- Waves 25, 35, 45... bring the **Queen Ant**, who drops ants as she walks.
- Waves 30, 40, 50... bring the **Raccoon**: ice does not slow or freeze it, and it eats ten bites.
  It comes instead of the rats.
- Older endless bests stay, although they were harder to reach.

## Constraints

- Rules stay in `src/sim`, numbers in `src/data`; neither touches the browser or Three.js.
- `Game` gets what was bought as an option. It never reads storage.
- Saved games get a new version. Version 1 saves still load, with nothing bought; as it is unknown
  whether they kept the house rule, they can not earn that star.
- Damaged or missing progress in storage never breaks the game.

## Balance, checked by the test player

- The present balance tests keep passing with nothing bought; from stage 2 on, with recipes picked.
- No recipe is a must: whichever is picked first, a mixed defence still wins most games on normal.
- Every star can be earned on every map and difficulty with nothing bought, checked again in stage 2.
- With everything bought, hard still costs some cake.
- No single tower wins alone, Pepper Mill included.
- Picking recipes gets clearly further than ignoring them, and every endless run ends.

The figures above are starting points; these checks decide the final ones.

## Left to the builder

Costs, damage and reach of the new towers, their looks and sounds, the exact strength of burning
effects, boss health, and the layout details of the pantry.
