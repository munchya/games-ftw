import { ENEMY_COUNTED, ENEMY_HINTS, ENEMY_NAMES } from '../data/names';
import { waveAt } from '../data/waves';
import type { Game } from '../sim/game';

export interface WaveStatus {
  title: string;
  detail: string;
  /** Share of the current wave that is gone, 0 to 1. */
  progress: number;
}

function entrance({ entrances, track }: Game): string {
  return entrances.length === 2 ? 'from both sides' : track.map.entrances[entrances[0]];
}

/** `wave` counts from 1. */
function contents(wave: number): string {
  return waveAt(wave).map(g => `${g.count} ${ENEMY_COUNTED[g.kind][g.count === 1 ? 0 : 1]}`).join(', ');
}

function waveSize(wave: number): number {
  return waveAt(wave).reduce((sum, g) => sum + g.count, 0);
}

/** Introduces the bugs that are in the next wave for the first time; empty if there are none. */
export function newcomers(game: Game): string {
  if (game.phase !== 'ready' && game.phase !== 'countdown') return '';
  const met = new Set(Array.from({ length: game.wave }, (_, i) => waveAt(i + 1).map(g => g.kind)).flat());
  return waveAt(game.wave + 1)
    .filter(g => !met.has(g.kind))
    .map(g => `${ENEMY_NAMES[g.kind]}: ${ENEMY_HINTS[g.kind]}`)
    .join(' ');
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
        // A queen adds ants to a wave as she goes.
        progress: Math.max(0, (size - left) / size),
      };
    }
    case 'won':
      return { title: 'Cake saved!', detail: 'Every bug is gone', progress: 1 };
    case 'lost':
      return { title: 'The cake is gone', detail: 'The bugs ate it all', progress: 0 };
  }
}
