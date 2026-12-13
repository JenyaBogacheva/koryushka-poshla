import { LARGE_BOARD_SIZE } from './boardSize.js';
import type { Premium, PremiumMap } from './types.js';

// Standard Scrabble premium-square layout (also used by Russian Эрудит).
// Encoding: '.' = none, 'L' = DL, 'l' = TL, 'W' = DW, 'w' = TW, '*' = center.
const PATTERN: string[] = [
  'w..L...w...L..w',
  '.W...l...l...W.',
  '..W...L.L...W..',
  'L..W...L...W..L',
  '....W.....W....',
  '.l...l...l...l.',
  '..L...L.L...L..',
  'w..L...*...L..w',
  '..L...L.L...L..',
  '.l...l...l...l.',
  '....W.....W....',
  'L..W...L...W..L',
  '..W...L.L...W..',
  '.W...l...l...W.',
  'w..L...w...L..w',
];

function decode(ch: string): Premium {
  switch (ch) {
    case 'w': return 'TW';
    case 'W': return 'DW';
    case 'l': return 'TL';
    case 'L': return 'DL';
    case '*': return 'CENTER';
    case '.': return null;
    default: throw new Error(`Unknown premium char: ${ch}`);
  }
}

export const PREMIUMS: PremiumMap = PATTERN.map((row) =>
  Array.from(row).map(decode),
);

// One quadrant of the 19×19 house board, mirrored across the middle.
const LARGE_QUADRANT: string[] = [
  'w...L....w',
  '.W....l...',
  '..W.L.....',
  '...L....l.',
  'L.....W...',
  '.....l...L',
  '.l..W..L..',
  '......L...',
  '...l....L.',
  'w....L...*',
];

const LARGE_PREMIUMS: PremiumMap = Array.from({ length: LARGE_BOARD_SIZE }, (_, row) =>
  Array.from({ length: LARGE_BOARD_SIZE }, (_, col) =>
    decode(LARGE_QUADRANT[Math.min(row, LARGE_BOARD_SIZE - 1 - row)]!
      [Math.min(col, LARGE_BOARD_SIZE - 1 - col)]!),
  ),
);

export function premiumsForBoard(size: number): PremiumMap {
  return size === LARGE_BOARD_SIZE ? LARGE_PREMIUMS : PREMIUMS;
}
