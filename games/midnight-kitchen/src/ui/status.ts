import { ENEMY_COUNTED } from '../data/names';
import { WAVES } from '../data/waves';
import type { Game } from '../sim/game';

export interface WaveStatus {
  title: string;
  detail: string;
  /** Share of the current wave that is gone, 0 to 1. */
  progress: number;
}

function entrance({ entrances }: Game): string {
  if (entrances.length === 2) return 'from both sides';
  return entrances[0] === 'top' ? 'from the top' : 'from the bottom';
}

/** `wave` counts from 1. */
function contents(wave: number): string {
  return WAVES[wave - 1].map(g => `${g.count} ${ENEMY_COUNTED[g.kind][g.count === 1 ? 0 : 1]}`).join(', ');
}

function waveSize(wave: number): number {
  return WAVES[wave - 1].reduce((sum, g) => sum + g.count, 0);
}

/** What the board says about the wave. */
export function waveStatus(game: Game): WaveStatus {
  switch (game.phase) {
    case 'ready':
      return { title: 'Ready when you are', detail: `First up: ${contents(1)}`, progress: 0 };
    case 'countdown':
      return {
        title: `Next wave in ${Math.ceil(game.countdown)} s`,
        detail: `Coming: ${contents(game.wave + 1)}`,
        progress: 0,
      };
    case 'wave': {
      const left = game.enemiesLeft;
      const size = waveSize(game.wave);
      return {
        title: `${left} ${left === 1 ? 'bug' : 'bugs'} left`,
        detail: `${contents(game.wave)}, ${entrance(game)}`,
        progress: (size - left) / size,
      };
    }
    case 'won':
      return { title: 'Cake saved!', detail: 'Every bug is gone', progress: 1 };
    case 'lost':
      return { title: 'The cake is gone', detail: 'The bugs ate it all', progress: 0 };
  }
}
