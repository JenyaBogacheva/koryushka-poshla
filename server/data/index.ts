import { LARGE_TILE_COUNT } from '@shared/boardSize.js';
import raw from './tiles-ru.json' with { type: 'json' };

export type TileDistributionEntry = {
  letter: string;
  count: number;
  points: number;
  isBlank: boolean;
};

const NORMALISED: TileDistributionEntry[] = (raw as Array<{
  letter: string;
  count: number;
  points: number;
  isBlank?: boolean;
}>).map((e) => ({
  letter: e.letter,
  count: e.count,
  points: e.points,
  isBlank: e.isBlank === true,
}));

export function loadTileDistribution(): TileDistributionEntry[] {
  return NORMALISED.map((e) => ({ ...e })); // shallow copy so callers can't mutate the cache
}

export function totalTileCount(dist: TileDistributionEntry[]): number {
  return dist.reduce((sum, e) => sum + e.count, 0);
}

// Keep the original proportions and assign rounding leftovers to the largest fractions.
export function loadLargeTileDistribution(): TileDistributionEntry[] {
  const total = totalTileCount(NORMALISED);
  const scaled = loadTileDistribution().map((tile) => {
    const numerator = tile.count * LARGE_TILE_COUNT;
    return { tile: { ...tile, count: Math.floor(numerator / total) }, remainder: numerator % total };
  });
  const missing = LARGE_TILE_COUNT - totalTileCount(scaled.map(({ tile }) => tile));
  const ranked = [...scaled].sort((a, b) => b.remainder - a.remainder);
  for (const { tile } of ranked.slice(0, missing)) tile.count++;
  return scaled.map(({ tile }) => tile);
}
