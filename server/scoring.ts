import type { Board, GameState, Placement, WordFormed } from '@shared/types';
import { premiumsForBoard } from '@shared/premiums.js';
import { eruditLetterPoints } from './data/tiles-erudit.js';
import { loadTileDistribution } from './data/index.js';

const POINTS_BY_LETTER: Map<string, number> = (() => {
  const m = new Map<string, number>();
  for (const e of loadTileDistribution()) {
    if (!e.isBlank) m.set(e.letter, e.points);
  }
  return m;
})();

function pointsOfPlayedAs(letter: string): number {
  return POINTS_BY_LETTER.get(letter) ?? 0;
}

// Flat bonus for a long word — a fixed house rule (not a configurable setting).
const LONG_WORD_MIN_LEN = 7;
const LONG_WORD_BONUS = 5;

export type ScoreMoveOpts = { centerBonusUsed: boolean; tileSet?: GameState['tileSet'] };

export type ScoreMoveResult = {
  totalScore: number;
  perWord: Array<WordFormed & { score: number }>;
  bingoBonus: boolean;
  centerNowUsed: boolean;
};

export function scoreMove(
  board: Board,
  words: WordFormed[],
  newPlacements: Placement[],
  opts: ScoreMoveOpts,
): ScoreMoveResult {
  const premiums = premiumsForBoard(board.length);
  const letterPoints = opts.tileSet === 'erudit' ? eruditLetterPoints : pointsOfPlayedAs;
  let total = 0;
  const perWord: Array<WordFormed & { score: number }> = [];

  for (const w of words) {
    let letterSum = 0;
    let wordMult = 1;
    for (const c of w.cells) {
      const cell = board[c.row]![c.col]!;
      // Blanks score 0; otherwise look up the played-as letter's canonical points.
      const pts = cell.fromBlank ? 0 : letterPoints(cell.playedAs);
      const premium = premiums[c.row]![c.col];
      let letterScore = pts;
      if (premium === 'DL') letterScore *= 2;
      else if (premium === 'TL') letterScore *= 3;
      letterSum += letterScore;
      if (premium === 'DW') wordMult *= 2;
      else if (premium === 'TW') wordMult *= 3;
      else if (premium === 'CENTER' && !opts.centerBonusUsed) wordMult *= 2;
    }
    let wordScore = letterSum * wordMult;
    // +5 for a long word (7+ letters), added flat after multipliers, per formed word.
    if (w.cells.length >= LONG_WORD_MIN_LEN) wordScore += LONG_WORD_BONUS;
    perWord.push({ ...w, score: wordScore });
    total += wordScore;
  }

  const bingoBonus = newPlacements.length === 7;
  if (bingoBonus) total += 10;

  const center = Math.floor(board.length / 2);
  const centerNowUsed = newPlacements.some((p) => p.row === center && p.col === center);

  return { totalScore: total, perWord, bingoBonus, centerNowUsed };
}
