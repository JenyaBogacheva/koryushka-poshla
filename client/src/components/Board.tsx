import { LARGE_BOARD_SIZE } from '@shared/boardSize.js';
import type { Board as BoardT } from '@shared/types';
import { premiumsForBoard } from '@shared/premiums';
import { Square } from './Square.js';

const DEFAULT_SQUARE_SIZE = 42;

type Props = { board: BoardT; readOnly?: boolean; size?: number };

export function Board({ board, readOnly = false, size = DEFAULT_SQUARE_SIZE }: Props) {
  const grid = board.length;
  const premiums = premiumsForBoard(grid);
  const large = grid === LARGE_BOARD_SIZE;
  const tiles = (
    <div
      className="grid bg-cell rounded"
      style={{
        gridTemplateColumns: `repeat(${grid}, ${size}px)`,
        gridTemplateRows: `repeat(${grid}, ${size}px)`,
        padding: 4,
        boxShadow:
          '0 14px 36px rgba(50,40,25,0.28), 0 0 0 6px var(--color-panel), 0 0 0 7px rgba(60,50,35,0.28)',
      }}
    >
      {board.flatMap((row, r) =>
        row.map((cell, c) => (
          <Square
            key={`${r},${c}`}
            row={r}
            col={c}
            cell={cell}
            premium={premiums[r]![c]!}
            size={size}
            readOnly={readOnly}
          />
        )),
      )}
    </div>
  );
  return large ? (
    <div className="min-h-0 max-w-full overflow-auto p-2">
      {tiles}
    </div>
  ) : tiles;
}
