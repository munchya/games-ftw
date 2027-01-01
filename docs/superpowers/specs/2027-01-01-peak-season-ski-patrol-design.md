# Peak Season: ski patrol on the slopes

Approved by the user in conversation on 2027-01-01.

## Why

Ski patrol is only a number today: it is never seen on a normal day, and accidents stop completely once every slope is covered.
The user wants to see patrollers ski all day, more of them with more patrol stations, and to see them help after an accident while
only a small part of the slope is closed.

## Approaches

1. Only for show: patrollers and rescues are scenes without effect. Least work, but more patrol would not help anyone faster.
2. **Real patrollers (picked by the user):** each has a place on the mountain and has to get to the accident.
3. The player sends them by hand. More control, but a chore in a big resort.

## Design

- **Patrolling:** one pair to start with, two more for each station. Red jackets with a white cross. They ski the slopes, ride the lifts
  back up, and favor busy and steep slopes. They go in at night.
- **Accidents:** rare, also with full patrol. More likely on worn, crowded or too difficult slopes. Small falls stay as they are.
- **Rescue:** the closest free pair comes from above, by lift first if needed. One plants crossed skis just above the injured guest,
  the other helps. Then they take the guest down on a rescue sled.
- **Closed area:** about 30 m of the slope, only on the side where the guest lies. Others slow down and pass on the other side. The
  slope stays open. The area opens again when the sled leaves.
- **Waiting:** quick help costs almost no mood, a long wait upsets the guest and those who pass. When all pairs are busy the next
  accident waits, and the game suggests another station.
- **Skiing yourself:** patrollers and rescues are there too, and the crossed skis are solid. Races have no accidents.
- **Extras:** click a patroller to see what they are doing. The chief "Mountain doctor" makes treatment faster.

## Not included

Avalanche work stays as it is. Cross-country trails have no accidents.

## Constraints

- Old saved resorts must load. Runs in the browser, so patrollers share the drawing of other skiers.
- A guest stands for several people; only one of them is injured.

## Left to the builder

Exact chances, times and distances, tuned with the tests and the bot that plays the game.
