import { describe, expect, it } from 'vitest';
import { unstagedTiles } from '../client/src/draftRack.js';
import type { Tile } from '@shared/types';

describe('tiles available for a draft trade', () => {
  it('keeps staged tiles on the board and offers the remaining rack tiles', () => {
    const rack: Tile[] = [
      { id: 'a', letter: 'А', points: 1, isBlank: false },
      { id: 'b', letter: 'Б', points: 3, isBlank: false },
      { id: 'v', letter: 'В', points: 1, isBlank: false },
    ];
    const draft = [{ tileId: 'b' }];
    expect(unstagedTiles(rack, draft).map((tile) => tile.id)).toEqual(['a', 'v']);
    expect(unstagedTiles(rack, [])).toEqual(rack);
    expect(unstagedTiles(rack, rack.map((tile) => ({ tileId: tile.id })))).toEqual([]);
    expect(rack).toHaveLength(3);
    expect(draft).toEqual([{ tileId: 'b' }]);
  });
});
