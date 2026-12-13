import { Game } from './game.js';
import type { GameState, Placement } from '@shared/types';

export type ScriptedRunOptions = {
  /** Delay between moves in milliseconds. 0 in tests/demo, ~2000 in the live server so a human can watch. */
  delayMs: number;
  /** Called with the initial post-startGame snapshot, then after each submitMove/passTurn and after endGame. */
  onSnapshot: (state: GameState) => void;
};

const NUM_TURNS = 9;

export function scriptedPlacements(state: GameState): Placement[] {
  const center = Math.floor(state.board.length / 2);
  const row = state.board[center]!;
  const first = row.findIndex((cell) => cell !== null);
  const rack = state.players[state.turnIndex].rack;
  const placements = (count: number, start: number) => rack.slice(0, count).map((tile, i) => ({
    tileId: tile.id, playedAs: tile.isBlank ? 'А' : tile.letter, row: center, col: start + i,
  }));
  if (first === -1) return placements(state.settings.minWordLen, center);
  const nextRight = row.findIndex((cell, col) => col > first && cell === null);
  if (nextRight !== -1) return placements(1, nextRight);
  if (first > 0) return placements(1, first - 1);
  return [];
}

function sleep(ms: number): Promise<void> {
  return ms === 0 ? Promise.resolve() : new Promise((res) => setTimeout(res, ms));
}

export function buildScriptedGame(): Game {
  const g = new Game({ seed: 42 });
  g.joinPlayer(0, 'Женя');
  g.joinPlayer(1, 'Мама');
  g.joinPlayer(2, 'Папа');
  g.startGame();
  while (g.snapshot().phase === 'drawing') {
    const ds = g.snapshot().drawState!;
    for (const slot of ds.candidates) {
      const cur = g.snapshot().drawState!;
      if (cur.draws.some((d) => d.slot === slot)) continue;
      g.drawForOrderTile(slot);
    }
  }
  return g;
}

export async function runScriptedGame(g: Game, opts: ScriptedRunOptions): Promise<void> {
  // Emit the initial post-startGame snapshot so listeners see the dealt racks.
  opts.onSnapshot(g.snapshot());
  await sleep(opts.delayMs);

  for (let turn = 0; turn < NUM_TURNS; turn++) {
    const state = g.snapshot();
    const result = g.submitMove(state.turnIndex, scriptedPlacements(state));
    if (!result.ok) g.passTurn(state.turnIndex);

    opts.onSnapshot(g.snapshot());
    await sleep(opts.delayMs);
  }

  g.endGame(0);
  opts.onSnapshot(g.snapshot());
}
