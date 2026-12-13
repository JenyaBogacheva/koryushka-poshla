import type { TileDistributionEntry } from './index.js';

// Tile counts and values from the Erudit table at erudit-game.ru/rules/#erudit.
// Koryushka uses this tile set with its own house rules and 15×15 board.
const LETTERS: [letter: string, count: number, points: number][] = [
  ['А', 10, 1], ['Б', 3, 3], ['В', 5, 2], ['Г', 3, 3], ['Д', 5, 2], ['Е', 9, 1],
  ['Ж', 2, 5], ['З', 2, 5], ['И', 8, 1], ['Й', 4, 2], ['К', 6, 2], ['Л', 4, 2],
  ['М', 5, 2], ['Н', 8, 1], ['О', 10, 1], ['П', 6, 2], ['Р', 6, 2], ['С', 6, 2],
  ['Т', 5, 2], ['У', 3, 3], ['Ф', 1, 10], ['Х', 2, 5], ['Ц', 1, 10], ['Ч', 2, 5],
  ['Ш', 1, 10], ['Щ', 1, 10], ['Ъ', 1, 10], ['Ы', 2, 5], ['Ь', 2, 5], ['Э', 1, 10],
  ['Ю', 1, 10], ['Я', 3, 3],
];

const LETTER_POINTS = new Map(LETTERS.map(([letter, , points]) => [letter, points]));

export function eruditLetterPoints(letter: string): number {
  return LETTER_POINTS.get(letter === 'Ё' ? 'Е' : letter) ?? 0;
}

export function loadEruditTileDistribution(): TileDistributionEntry[] {
  return [
    ...LETTERS.map(([letter, count, points]) => ({ letter, count, points, isBlank: false })),
    { letter: '', count: 3, points: 0, isBlank: true },
  ];
}
