# Peak Season

A ski resort tycoon on real mountains. So far: Kopaonik, lifts, slopes, guests, buildings,
money, weather, transport, goals and sound. Summer and three more mountains come later
([design](../../docs/superpowers/specs/2026-12-26-ski-resort-design.md)).

## How to play

- Pick a lift and click its two ends. The first one has to start in the orange circle around the village.
- Pick **Slope** and click your way down from the top of a lift. Its steepest part gives it a color: green, blue, red or
  black. Purple is too steep. Going around makes it easier.
- Ends snap to lifts and slopes nearby. Slopes can also join, cross or branch off each other.
- Beginners need green or blue slopes. Everyone dislikes long queues and wants variety.
- **Buildings** go inside the large orange circle; a mountain hut or ski patrol can also stand near a lift or slope up on
  the mountain. Guests need ski rental and food. Hotels bring more guests. Staff housing and power stations let you
  build more.
- **Money** has the ski pass price, room and food prices, service, loans, advertising and the weekly report.
- **Resort** shows how much electricity, staff housing, beds, tables and grooming is used. A red dot means something is
  running short.
- Skiers wear the slopes down, from smooth snow to tracks to bumps. Every three weeks night falls and the groomers smooth
  them again. Garages bring more groomers.
- Slopes can be 24 to 60 m wide. Choose while drawing, or click a slope later. Wide ones cost more but wear more slowly.
- The weather changes: sun, clouds, snow, storms that slow the lifts, and thaws. Snow cannons (click a slope) help when it
  is cold but snow is thin.
- **Travel** shows how guests get here: parking, buses, a railway and flights. Each has room for only so many.
- The yellow box shows the next goal and its reward. Click it for all of them.
- The box at the bottom left shows the altitude at the mouse. **Heights** adds height lines (every 20 m, bold every 100 m)
  and steepness colors.
- Click a lift, slope, building or guest to learn more, or to remove what you built for half its price.

There are two modes. **Bluebird Day** is relaxed: lots of money, cheaper building, and you can't lose. **Mountain Boss** is a
real business: interest on loans, demanding guests, and one rescue before the resort closes. The resort is saved in the
browser every few seconds, with its guests, and goes on from there after a reload.

Drag to move, right-drag to turn, scroll to zoom. L, S, B, M, R and T open lifts, slope, buildings, money, resort and travel. Space pauses, Escape cancels, Backspace undoes a point, Enter
finishes a slope.

## Code

- `src/data`: every number, and the height files
- `src/sim`: the rules, in meters, with no drawing or browser code
- `src/view`: the 3D mountain and everything on it
- `src/ui`: tools, menus, money window, screens and saving
- `tools/fetch-terrain.mjs`: makes the height files

## Credits

Kopaonik's heights come from EU-DEM, produced using Copernicus data and information funded by the European Union, through
Mapzen's terrain tiles. The heights were smoothed and made smaller. This game is not connected to the real resort.
