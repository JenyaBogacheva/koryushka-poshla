import { describe, expect, it } from 'vitest';
import type { GameEvent, MoveRecord, Slot } from '@shared/types';
import { summarizeGame } from '@shared/recap.js';

function move(slot: Slot, words: string[], warnings: string[] = []): MoveRecord {
  return {
    kind: 'move', slot, wordsFormed: words.map((word) => ({ word, cells: [], score: 1 })),
    dictionaryWarnings: warnings, placements: [], totalScore: 1, bingoBonus: false, helperSlot: null, timestamp: 0,
  };
}

describe('game recap', () => {
  it('keeps ties, dictionary flags and help directions without inventing legacy attribution', () => {
    const events: GameEvent[] = [
      move(0, ['КОТ', 'КОРЮШКА'], ['КОРЮШКА']),
      move(2, ['КАЛЬМАР', 'КОТ']),
      { kind: 'assist', helperSlot: 0, helpedSlot: 2, points: 5, timestamp: 1 },
      { kind: 'assist', helperSlot: 0, helpedSlot: 2, points: 5, timestamp: 2 },
      { kind: 'assist', helperSlot: 0, points: 5, timestamp: 3 },
    ];
    const recap = summarizeGame(events);
    expect(recap.longest.map(({ word }) => word)).toEqual(['КОРЮШКА', 'КАЛЬМАР']);
    expect(recap.offDictionary).toEqual([{ word: 'КОРЮШКА', slot: 0 }]);
    expect(recap.words).toEqual(['КОТ', 'КОРЮШКА', 'КАЛЬМАР']);
    expect(recap.assists).toEqual([
      { helperSlot: 0, helpedSlot: 2, points: 10 },
      { helperSlot: 0, helpedSlot: null, points: 5 },
    ]);
  });

  it('handles games without a move or assist', () => {
    expect(summarizeGame([])).toEqual({ longest: [], offDictionary: [], words: [], assists: [] });
  });
});
