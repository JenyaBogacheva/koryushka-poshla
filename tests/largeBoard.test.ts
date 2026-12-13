import { describe, expect, it } from 'vitest';
import { Game } from '../server/game.js';
import { applyPlacements, createEmptyBoard, extractWordsFormed } from '../server/board.js';
import { validateMove } from '../server/moves.js';
import { scoreMove } from '../server/scoring.js';
import { premiumsForBoard } from '@shared/premiums.js';
import type { Tile } from '@shared/types';

describe('large-board preset', () => {
  it('uses the larger bag, preserves the chosen board on reload and locks when drawing begins', () => {
    const g = new Game({ seed: 41 });
    for (const slot of [0, 1, 2] as const) g.joinPlayer(slot, String(slot));
    g.startGame();
    g.setBoardSize(19);
    const snapshot = g.snapshot();
    expect(snapshot.board).toHaveLength(19);
    expect(snapshot.bag).toHaveLength(168);
    expect(new Set(snapshot.bag.map((tile) => tile.id)).size).toBe(168);
    expect(Game.fromState(snapshot).snapshot().board).toHaveLength(19);
    g.drawForOrderTile(0);
    expect(() => g.setBoardSize(15)).toThrow();
  });

  it('validates and scores the new center and edges', () => {
    const board = createEmptyBoard(19);
    const rack: Tile[] = ['К', 'О', 'Т'].map((letter) => ({ id: letter, letter, points: 1, isBlank: false }));
    const center = rack.map((tile, i) => ({ tileId: tile.id, playedAs: tile.letter, row: 9, col: 8 + i }));
    expect(validateMove(board, rack, center, true)).toEqual({ ok: true });
    expect(validateMove(board, rack, center.map((p) => ({ ...p, row: 7 })), true))
      .toMatchObject({ ok: false, error: { kind: 'first-move-must-cover-center' } });
    applyPlacements(board, center, rack);
    expect(premiumsForBoard(19)[9]?.[9]).toBe('CENTER');
    expect(scoreMove(board, extractWordsFormed(board, center), center, { centerBonusUsed: false }))
      .toMatchObject({ totalScore: 8, centerNowUsed: true });

    const edge = center.map((p, i) => ({ ...p, row: 18, col: 16 + i }));
    applyPlacements(board, edge, rack);
    expect(extractWordsFormed(board, edge).map((word) => word.word)).toEqual(['КОТ']);
    expect(validateMove(board, rack, [{ ...edge[0]!, row: 19 }], false))
      .toMatchObject({ ok: false, error: { kind: 'out-of-range' } });
  });
});
