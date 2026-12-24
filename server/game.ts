import { LARGE_BOARD_SIZE, STANDARD_BOARD_SIZE, type BoardSize } from '@shared/boardSize.js';
import { loadLargeTileDistribution } from './data/index.js';
import type { GameState, GameSettings, Player, Slot, Tile, Placement, MoveRecord, WordFormed, Letter } from '@shared/types';
import { DEFAULT_SETTINGS, MAX_TRADES_PER_TURN } from '@shared/types.js';
import { tradesRemaining } from '@shared/trades.js';
import { createBag, drawTiles, returnTiles, makeRng, bagFromTiles, type Bag } from './bag.js';
import { addTilesToRack, removeTilesFromRack, redrawEligible, isAllVowels } from './rack.js';
import { createEmptyBoard, applyPlacements, isEmpty, extractWordsFormed } from './board.js';
import { validateMove, type MoveError } from './moves.js';
import { scoreMove } from './scoring.js';
import { checkWords } from './dictionary.js';
import { compareLetterOrder, countCyrillicLetters } from './letters.js';
import { MAX_PURCHASES_PER_TURN, RACK_SIZE, type SwapOffer } from '@shared/types.js';
import { purchasesRemaining, PURCHASE_COST, SWAP_COST, TILE_OWNER_REWARD } from '@shared/trades.js';

export type GameOpts = { seed: number };

export type SubmitResult =
  | { ok: true; moveRecord: MoveRecord; dictionaryWarnings: string[] }
  | { ok: false; error: MoveError | { kind: 'not-your-turn' } | { kind: 'not-playing' } };

export type PreviewResult =
  | {
      ok: true;
      totalScore: number;
      bingoBonus: boolean;
      wordsFormed: WordFormed[];
      dictionaryWarnings: string[];
    }
  | { ok: false; error: MoveError | { kind: 'not-your-turn' } | { kind: 'not-playing' } };

// Only phrases that name the слово itself — keeps the celebratory line on-topic.
const SWAP_PHRASES = [
  'Какое крутое слово!',
  'Вот это слово так слово!',
];

// Configurable settings are bounded to sane, board-sized ranges. Client-supplied
// values are clamped here rather than trusted, since they arrive over the wire.
const SETTING_MIN = 2;
const SETTING_MAX = 15;

function sanitizeSettings(s: GameSettings): GameSettings {
  const clampInt = (v: number, min: number, max: number): number => {
    const n = Number.isFinite(v) ? Math.round(v) : min;
    return Math.max(min, Math.min(max, n));
  };
  return {
    swapMinWordLen: clampInt(s.swapMinWordLen, SETTING_MIN, SETTING_MAX),
    minWordLen: clampInt(s.minWordLen, SETTING_MIN, SETTING_MAX),
    maxTradesPerTurn: clampInt(s.maxTradesPerTurn, 0, MAX_TRADES_PER_TURN),
    maxPurchasesPerTurn: clampInt(s.maxPurchasesPerTurn, 0, MAX_PURCHASES_PER_TURN),
  };
}

export class Game {
  private state: GameState;
  private bag: Bag;
  // Single-level undo. Captured pre-mutation by submitMove/passTurn/redrawRack/claimBlank.
  // Cleared the moment a different slot acts. Not persisted to disk.
  private lastSnapshot: { state: GameState; bySlot: Slot } | null = null;
  // Round-1 draw snapshot: captured the moment all three candidates have drawn,
  // so the eventual DrawForOrderRecord reflects the initial three-way draw rather
  // than the tiebreak round(s).
  private initialDrawSnapshot: { slot: Slot; letter: Letter | null }[] | null = null;

  constructor(opts: GameOpts) {
    this.bag = createBag(makeRng(opts.seed));
    const players: [Player, Player, Player] = [0, 1, 2].map((slot) => ({
      slot: slot as Slot,
      name: '',
      connected: false,
      rack: [] as Tile[],
      rackVisible: true,
      score: 0,
      redrawEligible: false,
      canRevert: false,
    })) as [Player, Player, Player];
    this.state = {
      phase: 'waiting',
      players,
      turnIndex: 0,
      turnOrder: [0, 1, 2],
      board: createEmptyBoard(),
      bag: this.bag.tiles,
      centerBonusUsed: false,
      events: [],
      startedAt: null,
      drawState: null,
      pendingSwap: null,
      help: { revealed: false, suggestions: [] },
      settings: { ...DEFAULT_SETTINGS },
    };
  }

  static fromState(state: GameState): Game {
    const g = Object.create(Game.prototype) as Game;
    const cloned = structuredClone(state);
    // Games persisted before turn-order-by-draw lack turnOrder; default to seat order.
    if ((cloned as { turnOrder?: unknown }).turnOrder === undefined) {
      cloned.turnOrder = [0, 1, 2];
    }
    if ((cloned as { pendingSwap?: unknown }).pendingSwap === undefined) {
      cloned.pendingSwap = null;
    }
    if ((cloned as { help?: unknown }).help === undefined) {
      cloned.help = { revealed: false, suggestions: [] };
    }
    const savedSettings: Partial<GameSettings> | undefined = cloned.settings;
    cloned.settings = {
      swapMinWordLen: savedSettings?.swapMinWordLen ?? 7,
      minWordLen: savedSettings?.minWordLen ?? 2,
      maxTradesPerTurn: savedSettings?.maxTradesPerTurn ?? DEFAULT_SETTINGS.maxTradesPerTurn,
      maxPurchasesPerTurn: savedSettings?.maxPurchasesPerTurn ?? DEFAULT_SETTINGS.maxPurchasesPerTurn,
    };
    const bag = bagFromTiles(cloned.bag, makeRng(Date.now()));
    cloned.bag = bag.tiles;
    type Mutable = {
      bag: Bag;
      state: GameState;
      lastSnapshot: null;
      initialDrawSnapshot: null;
    };
    (g as unknown as Mutable).bag = bag;
    (g as unknown as Mutable).state = cloned;
    (g as unknown as Mutable).lastSnapshot = null;
    (g as unknown as Mutable).initialDrawSnapshot = null;
    return g;
  }

  joinPlayer(slot: Slot, name: string): void {
    const p = this.state.players[slot]!;
    p.name = name;
    p.connected = true;
  }

  /**
   * Update house-rule settings. Editable only before play begins (the жребий screen);
   * once a game is 'playing' the rules are locked so mid-game moves score consistently.
   */
  updateSettings(settings: Partial<GameSettings>): void {
    if (this.state.phase !== 'drawing') {
      throw new Error('Настройки можно менять только до начала игры');
    }
    this.state.settings = sanitizeSettings({ ...this.state.settings, ...settings });
  }

  startGame(): void {
    if (!this.state.players.every((p) => p.connected)) {
      throw new Error('Cannot start until all three slots are connected');
    }
    this.state.phase = 'drawing';
    this.state.drawState = { round: 1, candidates: [0, 1, 2], draws: [], rankedTop: [], rankedBottom: [] };
    this.initialDrawSnapshot = null;
  }

  setBoardSize(size: BoardSize): void {
    if (size !== STANDARD_BOARD_SIZE && size !== LARGE_BOARD_SIZE) throw new Error('Неверный размер поля');
    if (this.state.phase !== 'drawing' || this.state.drawState?.round !== 1 || this.state.drawState.draws.length > 0) {
      throw new Error('Поле можно поменять до первого жребия');
    }
    if (size === this.state.board.length) return;
    this.state.board = createEmptyBoard(size);
    this.bag = createBag(this.bag.rng, size === LARGE_BOARD_SIZE ? loadLargeTileDistribution() : undefined);
    this.state.bag = this.bag.tiles;
  }

  drawForOrderTile(slot: Slot): void {
    if (this.state.phase !== 'drawing' || this.state.drawState === null) {
      throw new Error('Game is not in drawing phase');
    }
    const ds = this.state.drawState;
    if (!ds.candidates.includes(slot)) {
      throw new Error(`Slot ${slot} is not a draw candidate`);
    }
    if (ds.draws.some((d) => d.slot === slot)) {
      throw new Error(`Slot ${slot} has already drawn this round`);
    }
    const tile = drawTiles(this.bag, 1)[0]!;
    const letter: Letter | null = tile.isBlank ? null : tile.letter;
    ds.draws.push({ slot, letter });
    returnTiles(this.bag, [tile]);
    this.state.bag = this.bag.tiles;

    if (ds.round === 1 && ds.draws.length === ds.candidates.length && this.initialDrawSnapshot === null) {
      this.initialDrawSnapshot = ds.draws.map((d) => ({ slot: d.slot, letter: d.letter }));
    }

    if (ds.draws.length < ds.candidates.length) return;
    this.resolveDrawRound();
  }

  private resolveDrawRound(): void {
    const ds = this.state.drawState!;
    const sorted = [...ds.draws].sort((a, b) => compareLetterOrder(a.letter, b.letter));

    // Group the candidates' draws into maximal equal-letter tiers, in rank order.
    const tiers: { slot: Slot; letter: Letter | null }[][] = [];
    for (const d of sorted) {
      const last = tiers[tiers.length - 1];
      if (last && compareLetterOrder(last[0]!.letter, d.letter) === 0) last.push(d);
      else tiers.push([d]);
    }

    // Singleton tiers are settled. With ≤3 players at most one tier can hold a tie.
    const tieIndex = tiers.findIndex((t) => t.length > 1);

    if (tieIndex === -1) {
      const order = [
        ...ds.rankedTop,
        ...sorted.map((d) => d.slot),
        ...ds.rankedBottom,
      ] as [Slot, Slot, Slot];
      this.finalizeDraw(order);
      return;
    }

    // Fix the tiers above/below the tie; only the tied slots draw again next round.
    const above = tiers.slice(0, tieIndex).flat().map((d) => d.slot);
    const below = tiers.slice(tieIndex + 1).flat().map((d) => d.slot);
    this.state.drawState = {
      round: ds.round + 1,
      candidates: tiers[tieIndex]!.map((d) => d.slot),
      draws: [],
      rankedTop: [...ds.rankedTop, ...above],
      rankedBottom: [...below, ...ds.rankedBottom],
    };
  }

  private finalizeDraw(order: [Slot, Slot, Slot]): void {
    for (const p of this.state.players) {
      const drawn = drawTiles(this.bag, RACK_SIZE);
      addTilesToRack(p.rack, drawn);
    }
    this.state.events.push({
      kind: 'drawForOrder',
      draws: this.initialDrawSnapshot ?? [],
      order,
      timestamp: Date.now(),
    });
    this.state.turnOrder = order;
    this.state.turnIndex = order[0];
    this.state.phase = 'playing';
    this.state.bag = this.bag.tiles;
    this.state.startedAt = Date.now();
    this.state.drawState = null;
    this.initialDrawSnapshot = null;
  }

  /** Next slot in the draw-decided play order (wraps around). */
  private nextSlot(slot: Slot): Slot {
    const order = this.state.turnOrder;
    return order[(order.indexOf(slot) + 1) % order.length]!;
  }

  // Per-turn word hints don't outlive the turn. Called wherever the turn advances.
  private resetHelp(): void {
    this.state.help = { revealed: false, suggestions: [] };
  }

  /**
   * Check that every word this move would form meets the minimum-word-length setting.
   * Runs on a scratch board so nothing is committed if the move is rejected.
   * Returns the offending word as a MoveError, or null if all words are long enough.
   */
  private tooShortWord(rack: Tile[], placements: Placement[]): MoveError | null {
    const min = this.state.settings.minWordLen;
    if (min <= 2) return null; // words are always ≥ 2 letters, so nothing to reject
    // House rule: once the bag is empty, the min-word-length floor lifts — short
    // words (down to the 2-letter geometric minimum) become playable.
    if (this.bag.tiles.length === 0) return null;
    const scratchRack = structuredClone(rack);
    const scratchTiles = removeTilesFromRack(scratchRack, placements.map((p) => p.tileId));
    const scratchBoard = structuredClone(this.state.board);
    applyPlacements(scratchBoard, placements, scratchTiles);
    for (const w of extractWordsFormed(scratchBoard, placements)) {
      if (w.cells.length < min) return { kind: 'word-too-short', word: w.word, min };
    }
    return null;
  }

  submitMove(slot: Slot, placements: Placement[]): SubmitResult {
    if (this.state.phase !== 'playing') return { ok: false, error: { kind: 'not-playing' } };
    if (slot !== this.state.turnIndex) return { ok: false, error: { kind: 'not-your-turn' } };

    const player = this.state.players[slot]!;

    const isFirst = isEmpty(this.state.board);
    const validation = validateMove(this.state.board, player.rack, placements, isFirst);
    if (!validation.ok) return { ok: false, error: validation.error };

    const tooShort = this.tooShortWord(player.rack, placements);
    if (tooShort !== null) return { ok: false, error: tooShort };

    this.state.pendingSwap = null;
    this.maybeClearRevertOnActionBy(slot);
    const preStateForRevert = structuredClone(this.state);

    // Pull the tiles being placed off the rack (we need actual Tile objects to apply).
    const tileIds = placements.map((p) => p.tileId);
    const placedTiles = removeTilesFromRack(player.rack, tileIds);

    applyPlacements(this.state.board, placements, placedTiles);
    const words = extractWordsFormed(this.state.board, placements);
    const score = scoreMove(this.state.board, words, placements, { centerBonusUsed: this.state.centerBonusUsed });

    player.score += score.totalScore;
    if (score.centerNowUsed) this.state.centerBonusUsed = true;

    // Refill to the standard rack size so purchased tiles do not raise the refill target.
    const drawn = drawTiles(this.bag, Math.max(0, RACK_SIZE - player.rack.length));
    addTilesToRack(player.rack, drawn);
    this.state.bag = this.bag.tiles;

    const dictionaryWarnings = checkWords(words.map((w) => w.word));
    const moveRecord: MoveRecord = {
      kind: 'move',
      slot,
      placements,
      wordsFormed: score.perWord.map<WordFormed>((w) => ({
        word: w.word, cells: w.cells, score: w.score,
      })),
      totalScore: score.totalScore,
      bingoBonus: score.bingoBonus,
      helperSlot: null,
      dictionaryWarnings,
      timestamp: Date.now(),
    };
    this.state.events.push(moveRecord);

    this.state.turnIndex = this.nextSlot(slot);
    this.resetHelp();

    this.armRevert(slot, preStateForRevert);
    return { ok: true, moveRecord, dictionaryWarnings };
  }

  giveAssist(toSlot: Slot): { ok: true } | { ok: false; error: { kind: 'not-playing' } | { kind: 'invalid-helper' } } {
    if (this.state.phase !== 'playing') return { ok: false, error: { kind: 'not-playing' } };
    if (toSlot !== 0 && toSlot !== 1 && toSlot !== 2) return { ok: false, error: { kind: 'invalid-helper' } };
    this.state.players[toSlot]!.score += 5;
    this.state.events.push({ kind: 'assist', helperSlot: toSlot, points: 5, timestamp: Date.now() });
    return { ok: true };
  }

  // Non-active players privately queue word hints for the current turn. Nothing is
  // shown to anyone (the active player sees only a count) until they call requestHelp.
  // Suggestions are per-turn — resetHelp() wipes them on every turn advance — and are
  // never logged as events or surfaced in game history.
  suggestWord(slot: Slot, word: string):
    | { ok: true }
    | { ok: false; error: { kind: 'not-playing' | 'cannot-suggest-own-turn' | 'help-already-revealed' | 'empty-word' } } {
    if (this.state.phase !== 'playing') return { ok: false, error: { kind: 'not-playing' } };
    if (slot === this.state.turnIndex) return { ok: false, error: { kind: 'cannot-suggest-own-turn' } };
    if (this.state.help.revealed) return { ok: false, error: { kind: 'help-already-revealed' } };
    const w = word.trim().toUpperCase().slice(0, 40);
    if (w.length === 0) return { ok: false, error: { kind: 'empty-word' } };
    this.state.help.suggestions.push({ slot, word: w });
    return { ok: true };
  }

  // The active player reveals all queued hints to everyone at once. Once per turn:
  // after this, further suggestWord calls are rejected until the turn advances.
  requestHelp(slot: Slot): { ok: true } | { ok: false; error: { kind: 'not-playing' | 'not-your-turn' } } {
    if (this.state.phase !== 'playing') return { ok: false, error: { kind: 'not-playing' } };
    if (slot !== this.state.turnIndex) return { ok: false, error: { kind: 'not-your-turn' } };
    this.state.help.revealed = true;
    return { ok: true };
  }

  offerSwap(fromSlot: Slot, toSlot: Slot, giveTileId: string, takeTileId: string, word: string): void {
    this.validateTileOffer(fromSlot, toSlot, takeTileId);
    if (tradesRemaining(this.state) === 0) throw new Error('Лимит обменов на этот ход исчерпан');
    const from = this.state.players[fromSlot];
    if (!from.rack.some((t) => t.id === giveTileId)) throw new Error('Вашей плитки нет на стойке');
    const swapMin = this.state.settings.swapMinWordLen;
    if (countCyrillicLetters(word) < swapMin) {
      throw new Error(`Слово должно быть не короче ${swapMin} букв`);
    }
    const phrase = SWAP_PHRASES[this.state.events.length % SWAP_PHRASES.length]!;
    this.queueTileOffer({ fromSlot, toSlot, giveTileId, takeTileId, word, phrase, createdAt: Date.now() });
  }

  offerPurchase(fromSlot: Slot, toSlot: Slot, takeTileId: string): void {
    this.validateTileOffer(fromSlot, toSlot, takeTileId);
    if (this.bag.tiles.length === 0) throw new Error('В мешке нет плитки на замену');
    if (purchasesRemaining(this.state) === 0) throw new Error('Лимит покупок или размер стойки исчерпан');
    this.queueTileOffer({ fromSlot, toSlot, takeTileId, purchase: true, createdAt: Date.now() });
  }

  private validateTileOffer(fromSlot: Slot, toSlot: Slot, takeTileId: string): void {
    this.assertTurn(fromSlot);
    if (this.state.pendingSwap !== null) throw new Error('Другое предложение уже ожидает ответа');
    if (toSlot === fromSlot || (toSlot !== 0 && toSlot !== 1 && toSlot !== 2)) {
      throw new Error('Неверный игрок для обмена');
    }
    const target = this.state.players[toSlot];
    if (!target.rackVisible) throw new Error('Стойка игрока скрыта');
    if (!target.rack.some((tile) => tile.id === takeTileId)) throw new Error('Плитки игрока нет на стойке');
  }

  private queueTileOffer(offer: SwapOffer): void {
    // A prior player's undo would otherwise rewind racks after the offer is accepted.
    this.maybeClearRevertOnActionBy(offer.fromSlot);
    this.state.pendingSwap = offer;
  }

  respondSwap(slot: Slot, accept: boolean): void {
    if (this.state.phase !== 'playing') throw new Error('Игра не в процессе');
    const offer = this.state.pendingSwap;
    if (offer === null) throw new Error('Нет предложения');
    if (slot !== offer.toSlot) throw new Error('Ответить может только адресат');
    if (accept !== true) {
      this.state.pendingSwap = null;
      return;
    }

    const from = this.state.players[offer.fromSlot];
    const to = this.state.players[offer.toSlot];
    const takeIdx = to.rack.findIndex((tile) => tile.id === offer.takeTileId);
    if (takeIdx === -1) {
      this.state.pendingSwap = null;
      throw new Error('Плитки изменились — предложение отменено');
    }

    if (offer.purchase) {
      if (this.bag.tiles.length === 0) throw new Error('В мешке нет плитки на замену');
      if (purchasesRemaining(this.state) === 0) throw new Error('Лимит покупок или размер стойки исчерпан');
      const replacement = drawTiles(this.bag, 1)[0]!;
      const taken = to.rack.splice(takeIdx, 1, replacement)[0]!;
      from.rack.push(taken);
      from.score -= PURCHASE_COST;
      this.state.events.push({
        kind: 'tilePurchase', fromSlot: offer.fromSlot, toSlot: offer.toSlot,
        tookLetter: taken.isBlank ? '' : taken.letter, timestamp: Date.now(),
      });
      // Undo of a prior rack action must not roll back a completed purchase.
      this.lastSnapshot = null;
    } else {
      const giveIdx = from.rack.findIndex((tile) => tile.id === offer.giveTileId);
      if (giveIdx === -1) {
        this.state.pendingSwap = null;
        throw new Error('Плитки изменились — обмен отменён');
      }
      const giveTile = from.rack.splice(giveIdx, 1)[0]!;
      const takeTile = to.rack.splice(takeIdx, 1)[0]!;
      from.rack.push(takeTile);
      to.rack.push(giveTile);
      from.score -= SWAP_COST;
      this.state.events.push({
        kind: 'swap', fromSlot: offer.fromSlot, toSlot: offer.toSlot, word: offer.word,
        gaveLetter: giveTile.isBlank ? '' : giveTile.letter,
        tookLetter: takeTile.isBlank ? '' : takeTile.letter, timestamp: Date.now(),
      });
    }
    to.score += TILE_OWNER_REWARD;
    this.state.pendingSwap = null;
  }

  cancelSwap(slot: Slot): void {
    if (this.state.phase !== 'playing') throw new Error('Игра не в процессе');
    const offer = this.state.pendingSwap;
    if (offer === null) throw new Error('Нет предложенного обмена');
    if (slot !== offer.fromSlot) throw new Error('Отменить может только предложивший');
    this.state.pendingSwap = null;
  }

  previewMove(slot: Slot, placements: Placement[]): PreviewResult {
    if (this.state.phase !== 'playing') return { ok: false, error: { kind: 'not-playing' } };
    if (slot !== this.state.turnIndex) return { ok: false, error: { kind: 'not-your-turn' } };

    const player = this.state.players[slot]!;
    const isFirst = isEmpty(this.state.board);
    const validation = validateMove(this.state.board, player.rack, placements, isFirst);
    if (!validation.ok) return { ok: false, error: validation.error };

    const tooShort = this.tooShortWord(player.rack, placements);
    if (tooShort !== null) return { ok: false, error: tooShort };

    const tileIds = placements.map((p) => p.tileId);
    const previewRack = structuredClone(player.rack);
    const placedTiles = removeTilesFromRack(previewRack, tileIds);
    const previewBoard = structuredClone(this.state.board);
    applyPlacements(previewBoard, placements, placedTiles);
    const words = extractWordsFormed(previewBoard, placements);
    const score = scoreMove(previewBoard, words, placements, { centerBonusUsed: this.state.centerBonusUsed });
    const dictionaryWarnings = checkWords(words.map((w) => w.word));

    return {
      ok: true,
      totalScore: score.totalScore,
      bingoBonus: score.bingoBonus,
      wordsFormed: score.perWord.map<WordFormed>((w) => ({ word: w.word, cells: w.cells, score: w.score })),
      dictionaryWarnings,
    };
  }

  snapshot(): GameState {
    const cloned = structuredClone(this.state);
    for (const p of cloned.players) {
      p.redrawEligible = redrawEligible(p.rack);
      p.canRevert = this.lastSnapshot !== null && this.lastSnapshot.bySlot === p.slot;
    }
    return cloned;
  }

  passTurn(slot: Slot): void {
    this.assertTurn(slot);
    this.state.pendingSwap = null;
    this.maybeClearRevertOnActionBy(slot);
    const pre = structuredClone(this.state);
    this.state.turnIndex = this.nextSlot(slot);
    this.resetHelp();
    this.state.events.push({ kind: 'pass', slot, timestamp: Date.now() });
    this.armRevert(slot, pre);
  }

  /**
   * Trade in all 7 tiles for new ones from the bag and pass the turn.
   * Unlike redrawRack (free swap on all-vowel / all-consonant racks), this
   * always advances the turn — the player gives up their move to refresh.
   */
  swapAllAndPass(slot: Slot): void {
    this.assertTurn(slot);
    const player = this.state.players[slot]!;
    if (this.bag.tiles.length === 0) {
      throw new Error('Bag is empty — cannot swap');
    }
    this.state.pendingSwap = null;
    const tileCount = player.rack.length;
    this.maybeClearRevertOnActionBy(slot);
    const pre = structuredClone(this.state);
    const allIds = player.rack.map((t) => t.id);
    const removed = removeTilesFromRack(player.rack, allIds);
    returnTiles(this.bag, removed);
    const drawn = drawTiles(this.bag, tileCount);
    addTilesToRack(player.rack, drawn);
    this.state.bag = this.bag.tiles;
    this.state.turnIndex = this.nextSlot(slot);
    this.resetHelp();
    this.state.events.push({ kind: 'redraw', slot, reason: 'swapAll', tileCount, timestamp: Date.now() });
    this.armRevert(slot, pre);
  }

  redrawRack(slot: Slot): void {
    this.assertTurn(slot);
    const player = this.state.players[slot]!;
    if (!redrawEligible(player.rack)) {
      throw new Error('Rack is not eligible for free redraw (must be all vowels or all consonants)');
    }
    const reason: 'allVowels' | 'allConsonants' =
      isAllVowels(player.rack) ? 'allVowels' : 'allConsonants';
    const tileCount = player.rack.length;
    this.maybeClearRevertOnActionBy(slot);
    const pre = structuredClone(this.state);
    const allIds = player.rack.map((t) => t.id);
    const removed = removeTilesFromRack(player.rack, allIds);
    returnTiles(this.bag, removed);
    const drawn = drawTiles(this.bag, Math.max(RACK_SIZE, tileCount));
    addTilesToRack(player.rack, drawn);
    this.state.bag = this.bag.tiles;
    // turn not advanced
    this.state.events.push({ kind: 'redraw', slot, reason, tileCount, timestamp: Date.now() });
    this.armRevert(slot, pre);
  }

  /**
   * Swap a real letter from `slot`'s rack onto a board cell holding a blank with the matching playedAs.
   * On success, the blank moves to `slot`'s rack. Allowed on the claimer's own turn, before submitMove.
   */
  claimBlank(slot: Slot, row: number, col: number, myTileId: string): void {
    this.assertTurn(slot);
    const cell = this.state.board[row]?.[col];
    if (!cell || !cell.fromBlank) throw new Error('Cell does not hold a blank');
    const player = this.state.players[slot]!;
    const idx = player.rack.findIndex((t) => t.id === myTileId);
    if (idx === -1) throw new Error('Tile not in rack');
    const real = player.rack[idx]!;
    if (real.isBlank) throw new Error('Cannot claim with another blank');
    if (real.letter !== cell.playedAs) {
      throw new Error(`Tile letter ${real.letter} does not match blank's playedAs ${cell.playedAs}`);
    }
    this.maybeClearRevertOnActionBy(slot);
    const pre = structuredClone(this.state);
    // Perform swap.
    const blank = cell.tile;
    player.rack.splice(idx, 1);
    player.rack.push(blank);
    this.state.board[row]![col] = {
      tile: real,
      playedAs: cell.playedAs,
      fromBlank: false,
    };
    this.state.events.push({
      kind: 'claimBlank',
      slot,
      row,
      col,
      letterAs: cell.playedAs,
      timestamp: Date.now(),
    });
    this.armRevert(slot, pre);
  }

  endGame(slot: Slot): void {
    if (this.state.phase !== 'playing') return; // idempotent if already finished
    this.state.pendingSwap = null;
    this.maybeClearRevertOnActionBy(slot);
    this.lastSnapshot = null; // ending the game finalizes everything
    this.state.phase = 'finished';
    this.state.events.push({
      kind: 'endGame',
      slot,
      cause: 'playerEnded',
      timestamp: Date.now(),
    });
  }

  revertLastTurn(slot: Slot): void {
    if (this.lastSnapshot === null) throw new Error('Nothing to revert');
    if (this.lastSnapshot.bySlot !== slot) throw new Error('Only the action author can revert');

    // Assists are independent of the placement being undone.
    const restored = this.lastSnapshot.state;
    for (const event of this.state.events.slice(restored.events.length)) {
      if (event.kind !== 'assist') continue;
      restored.players[event.helperSlot].score += event.points;
      restored.events.push(event);
    }
    this.state = restored;
    // Keep the existing seeded rng closure; rewind the bag's tile array to the restored state.
    this.bag.tiles = [...this.state.bag];
    this.state.bag = this.bag.tiles;

    this.lastSnapshot = null;
  }

  private armRevert(slot: Slot, preState: GameState): void {
    this.lastSnapshot = { state: preState, bySlot: slot };
  }

  private maybeClearRevertOnActionBy(slot: Slot): void {
    if (this.lastSnapshot !== null && this.lastSnapshot.bySlot !== slot) {
      this.lastSnapshot = null;
    }
  }

  toggleRackVisibility(slot: Slot, visible: boolean): void {
    this.state.players[slot]!.rackVisible = visible;
  }

  private assertTurn(slot: Slot): void {
    if (this.state.phase !== 'playing') throw new Error('Game is not in playing phase');
    if (slot !== this.state.turnIndex) throw new Error(`Not slot ${slot}'s turn`);
  }
}
