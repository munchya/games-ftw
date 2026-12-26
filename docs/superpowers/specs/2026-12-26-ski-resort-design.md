# Peak Season: ski resort tycoon

Working title. Status: waiting for approval.

## Intent

Pick a real mountain, start with an empty valley, and build a working ski resort: the way there, the
lifts and slopes, the village, and the business behind it. The pleasure is in shaping a real mountain
and watching guests use what you built. Money makes the choices matter.

**Goals**
- Four real mountains that need different resorts: Kopaonik, St. Moritz, Arosa, Niseko.
- Building freely, with real steepness deciding what a slope becomes.
- Costs and income a player can follow: every number can be traced to something they built.
- Getting there is part of the game: road, parking, bus, train, airport.
- Two modes, below.

**Not in this version:** steering a skier, multiplayer, a shared scoreboard, copying the real lifts and
slopes, avalanches, naming and managing single employees, phones (it should open, but is designed for a
mouse).

**It fails if** it is a spreadsheet with a mountain behind it, if there is one best way to build, or if
the player goes broke without seeing why.

## Modes

| | **Bluebird Day** (relaxed) | **Mountain Boss** (balanced) |
|---|---|---|
| Starting money | 12 million | 6 million, plus loans |
| Building costs | 40% lower | Full |
| Weather | Mostly good snow | Good and bad winters |
| Breakdowns | None | Lifts wear out and need upkeep |
| Guests | Patient | Leave over queues, price or snow |
| Out of money | Bank lends more without interest; you can't lose | One rescue loan at high interest. If that runs out, the resort closes and you can go back to the start of the season |

"Bluebird day" is what skiers call a sunny day after fresh snow. The mode is picked with the mountain and
stays for that resort. Both use the same rules with different numbers, kept in one data file.

## The mountains

Measured from the elevation data, in squares of about 7 x 7 km:

| | Height | Easy / medium / hard / expert ground | Character | Difficulty |
|---|---|---|---|---|
| Kopaonik, Serbia | 982-1999 m | 40 / 28 / 25 / 5% | Broad, gentle, family guests, cheap wages, less snow | Start here |
| Niseko, Japan | 168-1296 m | 42 / 24 / 20 / 6% | Huge snowfall, low and forested, guests from far away | Medium |
| Arosa, Switzerland | 1410-2872 m | 23 / 27 / 22 / 26% | High bowl, a small railway town, expensive to build | Medium |
| St. Moritz, Switzerland | 1759-3273 m | 20 / 29 / 28 / 19% | High, steep, wealthy guests with high demands | Hard |

The rest of each square is flat. All four are open from the start.

You start from an empty mountain, not today's resort. The game uses only place names, no logos or resort
brands, and says it is not connected to the real resorts. Money is in euros everywhere.

## Getting there

The real situation sets each starting point. "Upgrade" means paying for more capacity.

| | Road and parking | Bus | Train | Airport |
|---|---|---|---|---|
| Kopaonik | Yes | From Belgrade and Nis | None today: a new line is a huge late project | Nis, about 120 km, or Morava near Kraljevo, about 100 km |
| Niseko | Yes | From New Chitose, 2.5 to 3.5 hours | Slow line exists: upgrade | New Chitose, about 110 km |
| Arosa | One mountain road, low limit | Local only | Line from Chur, about 1 hour: upgrade | Zurich, about 3 hours by train |
| St. Moritz | Yes | Yes | About 3 hours from Zurich: upgrade | Engadin airport in nearby Samedan: small, wealthy guests |

- Each way in has a **daily capacity**, a **cost to improve**, a **yearly cost** and a **type of guest**.
  Cars bring local day visitors, buses budget groups, trains families, airports long-stay guests who spend more.
- Airports are off the map. You pay for a transfer service, then for a partnership that adds flights.
- Demand comes from rating, price, snow, size and advertising. Arrivals are the smaller of demand and capacity,
  so the game can say plainly: "400 people wanted to come but found no parking."

## Building

**Lifts:** click the bottom, then the top. Always a straight line. The preview shows length, height gained,
people per hour and cost. Types: button lift, chairlift, fast chairlift, gondola. Button lifts can't be steep;
gondolas cross anything and suit beginners and non-skiers.

**Slopes:** click points down the mountain; the line follows the ground. It must go downhill overall. The steepest
sustained part gives the color: under 15% green, under 25% blue, under 40% red, under 60% black, and above that not allowed.
The preview colors the line as you draw, so a small detour can turn a black slope red. Ends join a lift or slope
within 60 m. A lift with no way down, or a slope with no way back, is marked clearly.

Slope colors follow European signs: blue easy, red medium, black hard; green is the beginner area.

**Mountain services:** snow cannons per slope, groomer garage, ski patrol, mountain restaurant.

**Village:** hotel (budget, family, luxury), restaurant, ski rental, ski school, ticket office, parking, bus stop,
station, staff housing, power, water. They need gentle ground near the road. Snow cannons use water and power, so
infrastructure limits growth.

Anything can be sold for half its price. Trees are cleared automatically and cost a little.

## Guests

- Each has a type (beginner, family, sporty, expert, luxury), money to spend, and patience.
- A day: arrive, buy a pass, rent, ride and ski what suits them, eat, go home or to their hotel.
- They choose slopes near their level and avoid long queues, so a bad layout makes visible crowds.
- Clicking one shows what they think. Repeated complaints are collected: "38 guests: queue too long at Lift 2."
- Satisfaction moves the resort's rating from 1 to 5 stars, and the rating drives next week's demand.

## Money

**In:** ski passes, rooms, food, rental, lessons, parking. **Out:** building, wages, electricity, water, upkeep,
transport contracts, advertising, loan interest.

- The player sets the pass price and a price level for rooms and for food. Staffing follows what is built, with one
  "service level" setting. No single employees.
- A weekly report shows each item against last week, and each building shows what it earns and costs.
- Target for a healthy resort: passes bring in about half of all income, as in the real industry
  ([SAM](https://www.saminfo.com/archives/2020-2029/2026/march-2026/strength-in-stability): 52%).
- Prices are shaped like real ones, not exact. A fixed chairlift costs millions in reality (about 10 million euros
  for a new four-seater in [one French example](https://www.iloveski.org/en/2025/10/16/les-carroz-invests-in-the-future-with-a-refurbished-chairlift/)).
  The game scales building costs down so the first lift is affordable, and keeps the order and rough ratios.
  I found no solid public figures for snowmaking, groomers or wage shares, so those are game choices.

## Time and weather

- A year is a 16-week winter and a short summer. At normal speed winter takes about 9 minutes and summer 3; summer
  can be skipped. Pause, 1x, 2x and 4x. Building works while paused.
- Snow depends on height, week and the year's luck. Low, sunny slopes melt first, and snow cannons help when it is cold.
- Most building happens at once, but large projects (gondola, train, airport deal) take weeks.
- Milestones give direction without forcing it: 500 guests in a day, 4 stars, first profit, train opened.

## Approaches considered

**Guests.** (a) Numbers only: easy, but nothing to watch. (b) Simulate every guest: honest, but thousands would be
too slow. (c) **Chosen:** simulate up to about 600 skiers, each standing for a group of several guests. The crowds you
see are the crowds that earn and complain.

**Mountains.** (a) Load them live from a map service: any mountain, but it breaks if the service changes. (b) Make them
by hand: not real. (c) **Chosen:** download the four once, shrink them and ship them with the game, about 130 KB each.

**Slopes.** (a) Grid tiles as in Midnight Kitchen: simple, but wrong for real terrain. (b) Paint freely: hard to judge and
connect. (c) **Chosen:** click a line that follows the ground.

## How it is made (my calls)

- `games/peak-season/`, with TypeScript, Vite and Three.js as today. No new runtime dependency, no server.
- Same split as Midnight Kitchen: `src/data` (all numbers), `src/sim` (rules, no drawing, seeded randomness, fixed
  steps), `src/view`, `src/ui`. Rules and economy are tested without a browser, with a simulated player for balance.
- `tools/fetch-terrain.mjs` creates each height file, 256 x 256 points about 28 m apart; its output is committed. Heights are smoothed a
  little so slope colors aren't speckled.
- Lifts and slopes form a graph; skiers move along it. Skiers are drawn with instancing.
- Saves automatically each week in the browser, one resort per mountain, under `peak-season.save.v1.*`. Clearing browser
  data deletes them, so there is also export and import as a file.
- Credits: SRTM (US Geological Survey) for Niseko, EU-DEM (Copernicus, funded by the European Union) for the others.
  The fetch tool checks the actual source of each tile.
- Look: bright, clean snow with toy-like trees, lifts and buildings; the mountain sits like a model on a table.
  The interface stays small: a slim bar on top, tools at the bottom, details in popups.

## Stages

Each ends in something playable to try and correct before the next. Nothing goes online without a yes.

1. **The mountain:** Kopaonik in 3D, lifts, slopes with colors, guests who queue and ski. No money yet.
2. **The business:** village, prices, costs, loans, weekly report, satisfaction, rating, both modes.
3. **Getting there and seasons:** road, parking, bus, train, airport; snow, weather, summer, upkeep.
4. **All four mountains:** St. Moritz, Arosa and Niseko, saves, milestones, sound, balance, menu card.

## Main risks

- **Is drawing slopes fun?** Everything depends on it, so it comes first.
- **Speed** with 600 skiers and a full mountain: measured in stage 1; the skier count can drop.
- **Balance** across four mountains and two modes: simulated players, as in Midnight Kitchen.

## Sources for travel facts

[Kopaonik](https://www.skiresort.info/ski-resort/kopaonik/arrival-plane-train),
[Morava airport](https://wikipedia.com/wiki/Kopaonik_ski_resort),
[St. Moritz](https://www.stmoritz.com/en/arrival),
[Arosa](https://www.powderhounds.com/Europe/Switzerland/Arosa/Getting-There.aspx),
[Niseko bus](https://teikan.chuo-bus.co.jp/en/course/7768),
[Niseko routes](https://www.rome2rio.com/s/Chitose-Air-Base/Niseko)
