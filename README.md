# Games FTW

Small games to play in your browser: **https://munchya.github.io/games-ftw/**

| Game | What it is |
|---|---|
| [Midnight Kitchen](games/midnight-kitchen/README.md) | 3D tower defense on a kitchen counter |
| [Peak Season](games/peak-season/README.md) | Ski resort tycoon on real mountains, early version |

## Development

Needs Node 20.19 or newer in the 20 line, or 22.12 or newer.

```sh
npm install
npm run dev      # menu and all games, at the address it prints
npm test         # tests of every game
npm run build    # type check, then build the whole site into dist/
```

Every push to `main` is tested, built and published to GitHub Pages.

## Adding a game

1. Make a folder in `games/` with an `index.html`. The folder name becomes its link.
2. Add a card for it to `games/index.html`. A test fails if you forget.

Code used by more than one game lives in `games/shared/`.

All games on the site share one browser storage, so start saved keys with the game's name.
