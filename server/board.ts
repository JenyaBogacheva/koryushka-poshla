import type { Board, Cell, Placement, Tile, WordFormed } from '@shared/types';

import { STANDARD_BOARD_SIZE, type BoardSize } from '@shared/boardSize.js';

export const SIZE = STANDARD_BOARD_SIZE;

export function createEmptyBoard(size: BoardSize = SIZE): Board {
  return Array.from({ length: size }, () => Array<Cell | null>(size).fill(null));
}

export function isEmpty(board: Board): boolean {
  return board.every((row) => row.every((cell) => cell === null));
}

export function inRange(board: Board, row: number, col: number): boolean {
  return Number.isInteger(row) && Number.isInteger(col) && board[row]?.[col] !== undefined;
}

/**
 * Mutates the board: places each placement's tile (looked up from `tiles` by id) onto the cell.
 * Throws if a coord is out-of-range, the cell is occupied, or the tile id is unknown.
 */
export function applyPlacements(board: Board, placements: Placement[], tiles: Tile[]): void {
  const tilesById = new Map(tiles.map((t) => [t.id, t]));
  for (const p of placements) {
    if (!inRange(board, p.row, p.col)) {
      throw new Error(`Placement out of range: (${p.row}, ${p.col})`);
    }
    if (board[p.row]![p.col] !== null) {
      throw new Error(`Cell (${p.row}, ${p.col}) is already occupied`);
    }
    const tile = tilesById.get(p.tileId);
    if (!tile) throw new Error(`Tile ${p.tileId} not found`);
    board[p.row]![p.col] = {
      tile,
      playedAs: p.playedAs,
      fromBlank: tile.isBlank,
    };
  }
}

type Axis = 'H' | 'V';
const DIR: Record<Axis, { dr: number; dc: number }> = {
  H: { dr: 0, dc: 1 },
  V: { dr: 1, dc: 0 },
};

function runThrough(board: Board, row: number, col: number, axis: Axis) {
  const { dr, dc } = DIR[axis];
  // walk back to start
  let r = row, c = col;
  while (inRange(board, r - dr, c - dc) && board[r - dr]![c - dc] !== null) {
    r -= dr; c -= dc;
  }
  // walk forward, collecting cells
  const cells: { row: number; col: number; cell: Cell }[] = [];
  while (inRange(board, r, c) && board[r]![c] !== null) {
    cells.push({ row: r, col: c, cell: board[r]![c]! });
    r += dr; c += dc;
  }
  return cells;
}

function cellKey(row: number, col: number) { return `${row},${col}`; }

export function extractWordsFormed(board: Board, newPlacements: Placement[]): WordFormed[] {
  const newSet = new Set(newPlacements.map((p) => cellKey(p.row, p.col)));
  const seenRuns = new Set<string>();
  const result: WordFormed[] = [];

  for (const p of newPlacements) {
    for (const axis of ['H', 'V'] as const) {
      const run = runThrough(board, p.row, p.col, axis);
      if (run.length < 2) continue;
      // dedupe: identify run by start cell + axis
      const startKey = `${axis}:${run[0]!.row},${run[0]!.col}:${run.length}`;
      if (seenRuns.has(startKey)) continue;
      seenRuns.add(startKey);
      // require at least one new placement in the run
      const hasNew = run.some((x) => newSet.has(cellKey(x.row, x.col)));
      if (!hasNew) continue;
      result.push({
        word: run.map((x) => x.cell.playedAs).join(''),
        cells: run.map((x) => ({ row: x.row, col: x.col })),
        score: 0, // computed in scoring.ts
      });
    }
  }
  return result;
}
