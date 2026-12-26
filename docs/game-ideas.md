# Game ideas

The basis for each planned game. Every game gets its own design and approval before it is built.

## Order

1. **Ski resort tycoon**: top priority, being designed separately
2. **Last Train Home**: smallest, and works well on phones
3. **Sock Heist**: the first game with a character you steer
4. **Lighthouse**: small
5. **Stack the Fridge**: needs a physics library
6. **Tiny Planet Post**: the largest of the five

The order after the ski resort is a suggestion: small games first, so something new goes online often.

All games run in the browser with no server, live in their own folder in `games/`, and keep their
rules separate from the drawing code so the rules can be tested.

## Last Train Home

- **Idea:** Trains leave a tunnel, each in the color of its station. Tap junctions to send each one home.
- **A round:** 2 to 4 minutes. More trains, stations and speed as it goes on.
- **Controls:** Tap or click a junction. Nothing else.
- **Score and end:** A point per train that gets home, more for a streak. Three mistakes end the round.
- **First version:** One hand-made track with 5 stations and 4 junctions, endless mode, best score.
- **Hardest part:** Speeding up fairly, so there is always time for the tap that is needed.
- **Later:** More tracks, express trains, a daily challenge.

## Sock Heist

- **Idea:** A raccoon steals socks from a sleeping house and must be out before sunrise.
- **A round:** 3 to 5 minutes in one house.
- **Controls:** Arrow keys or WASD to walk, Shift to sneak, one key to grab. Touch needs a thumb stick.
- **Rules:** Torch beams and the dog's hearing raise an alarm meter. More socks make you slower and louder.
- **Score and end:** Socks carried out. Caught, or still inside at sunrise, and you lose them.
- **First version:** One house with 5 rooms, 10 socks, one patrolling person and one dog.
- **Hardest part:** Guards that feel fair: the player must always see why they were noticed.
- **Later:** More houses, gadgets, disguises.

## Lighthouse

- **Idea:** Ships cross a dark, stormy bay. They only avoid the rocks they can see in your beam.
- **A round:** One night, about 5 minutes.
- **Controls:** Move the mouse or drag to turn the beam. Hold to narrow it: longer reach, less width.
- **Score and end:** A point per ship in harbor. Three wrecks end the night.
- **First version:** One bay, two ship types, weather that gets worse, best score.
- **Hardest part:** Showing danger in the dark without making the screen unreadable.
- **Later:** Fog, a lamp that needs fuel, more bays.

## Stack the Fridge

- **Idea:** Fit awkward groceries into a fridge before the door closes. They roll, wobble and fall out.
- **A round:** 60 to 90 seconds per fridge.
- **Controls:** Drag to place, scroll or a second finger to turn.
- **Score and end:** The door must stay shut for 3 seconds. Points for items, bonus for time left.
- **First version:** 10 fridges, 12 groceries.
- **Hardest part:** Physics that is funny but not random. Try a physics library in a throwaway test first.
- **Later:** Eggs that break, a freezer, player-made fridges.

## Tiny Planet Post

- **Idea:** Deliver parcels by running around tiny round planets and jumping between them.
- **A round:** 5 to 10 minutes per route.
- **Controls:** Run, jump, and hold to jump further. The nearest planet pulls you in.
- **Score and end:** Parcels on time earn stamps, and stamps open new planets. You can't die, only lose time.
- **First version:** 5 planets, 6 deliveries.
- **Hardest part:** A camera that stays comfortable when "up" keeps changing. Test this before anything else.
- **Later:** Moving moons, fragile parcels, a jetpack.
