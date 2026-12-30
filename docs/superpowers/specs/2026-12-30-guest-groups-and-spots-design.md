# Peak Season: guest groups and good spots

Status: approved in chat on 2026-12-30.

## Intent

Peak Season had no long-term choices: goals stopped at 2,000 guests, everything could be built from the start, and
it didn't matter where a building stood. Two ideas from other games fix that:

- **Guest groups that grow with you (Anno).** Keep one group happy and the next one comes, with new buildings and new wishes.
- **Location matters (Civilization).** What stands nearby changes what a building earns.

**It fails if** it becomes a list of numbers to manage, if a beginner is punished without seeing why, or if a saved resort loses something.

## Guest groups

| Group | Needs | Brings |
|---|---|---|
| Weekenders (from the start) | Ski rental, restaurant, green or blue slope, a hotel | |
| Families | Family hotel, ski school, sledge run, 2.6 stars | Family hotel |
| Sport skiers | Red slope, black slope or snow park, mountain hut, après-ski bar, 3.3 stars | Après-ski bar |
| Luxury guests | Luxury hotel, spa, fine dining, wide slope (60 m), 3.8 stars | Luxury hotel, spa, fine dining |
| Celebrities | Private chalets, flights, fast lift or gondola, 4.3 stars | Private chalets |

- A group comes as soon as every need of the one before is met at the same moment, but
  not sooner than 4 weeks after the last one (families come at once). It never leaves again, but fewer of its
  guests come while needs are missing. Missing needs don't lower the rating.
- Groups differ in how well they ski, what they spend, and which hotel they like.
- Keeping celebrities happy is the new last goal.
- Bluebird Day asks for 0.4 stars less.
- Saved resorts keep what is built. A group whose buildings already stand has already come.
- Challenges have their own goals and little time, so there everything can be built and no groups come.

## Good spots

- Things nearby add or take a part of what a building earns, between -40% and +60%.
- While placing: the total and its reasons at the mouse, a green or orange ring, and rings around neighbors that gain or lose.
- After building, the same reasons are in its popup.
- Bluebird Day halves what is taken away.
- Only buildings that earn money are rated. Red still means "can't be built here".

## Approaches considered

1. Replace the three skill levels with the groups. Cleaner, but slopes, races and balance are built on skill levels.
2. **Chosen:** groups beside skill. Each guest has both, and the group only shifts how likely each skill is.
3. Location changes how many guests come. Harder to see and to explain than money, so location changes **earnings** only.

## How it is built

- `data/groups.ts`, `sim/groups.ts`: the groups, their needs, who has come.
- `data/spots.ts`, `sim/spots.ts`: the rules for spots, and rating one.
- `ui/groups.ts`: the window with a card for each group, and the chip on the left.
- New buildings: après-ski bar, spa, fine dining, private chalets, with models and photos from the game.
- New chance rolls use their own dice, so older parts of the game keep theirs.

Tests: groups come in order, locked buildings say why, old saves keep everything, spots change earnings, every group can be
reached by a sensible player on Kopaonik, and the existing balance limits still hold.
