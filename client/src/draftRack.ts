import type { Placement, Tile } from '@shared/types';

export function unstagedTiles(rack: Tile[], draft: Pick<Placement, 'tileId'>[]): Tile[] {
  const stagedIds = new Set(draft.map((p) => p.tileId));
  return rack.filter((tile) => !stagedIds.has(tile.id));
}
