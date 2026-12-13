import { describe, expect, it } from 'vitest';
import type { Tile } from '@shared/types';
import { Game } from '../server/game.js';
import { substitutionPoints } from '@shared/letters.js';
import { applyPlacements, createEmptyBoard, extractWordsFormed } from '../server/board.js';
import { scoreMove } from '../server/scoring.js';

describe('Erudit tile preset', () => {
  it('uses a standard board with the Erudit tile counts and values', () => {
    const game = new Game({ seed: 17 });
    for (const slot of [0, 1, 2] as const) game.joinPlayer(slot, String(slot));
    game.startGame();
    game.setBoardSize(19);
    game.selectEruditTiles();
    const snapshot = game.snapshot();
    expect(snapshot.board).toHaveLength(15);
    expect(snapshot.bag).toHaveLength(131);
    expect(snapshot.bag.filter((tile) => tile.isBlank)).toHaveLength(3);
    expect(snapshot.bag.filter((tile) => tile.letter === 'Ё')).toHaveLength(0);
    expect(snapshot.bag.filter((tile) => tile.letter === 'Й' && tile.points === 2)).toHaveLength(4);
    expect(Game.fromState(snapshot).snapshot().tileSet).toBe('erudit');
    game.setBoardSize(15);
    expect(game.snapshot().bag).toHaveLength(105);
    game.drawForOrderTile(0);
    expect(() => game.selectEruditTiles()).toThrow();
  });

  it('scores Erudit values and displays the corresponding substitution value', () => {
    const board = createEmptyBoard();
    const tile: Tile = { id: 'a', points: 1, letter: 'И', isBlank: false, alternatePoints: 2 };
    const second: Tile = { id: 'b', points: 2, letter: 'В', isBlank: false, alternatePoints: 2 };
    const placements = [
      { row: 7, col: 7, tileId: tile.id, playedAs: 'Й' },
      { row: 7, col: 8, tileId: second.id, playedAs: 'В' },
    ];
    applyPlacements(board, placements, [tile, second]);
    expect(substitutionPoints('Й', tile)).toBe(2);
    const score = scoreMove(board, extractWordsFormed(board, placements), placements, {
      centerBonusUsed: false, tileSet: 'erudit',
    });
    expect(score.totalScore).toBe(8);
  });
});
