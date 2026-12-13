import type { GameState, Slot } from '@shared/types';
import { buildScriptedGame, scriptedPlacements } from '../server/scripted-game.js';
import { perMoveBadges, endGameBadges } from '../shared/badges.js';

let lastTurn = -1;

function printSnapshot(state: GameState): void {
  const turn = state.events.length;
  if (turn !== lastTurn) {
    lastTurn = turn;
    const last = state.events[turn - 1];
    if (last && last.kind === 'move') {
      const player = state.players[last.slot]!;
      const placement = last.placements[0]!;
      console.log(
        `Turn ${turn - 1}: ${player.name} placed ${placement.playedAs} at (${placement.row},${placement.col}) — ` +
        `+${last.totalScore} (${last.wordsFormed.map((w) => w.word).join(', ')})`,
      );
    }
  }
}

function main(): void {
  const g = buildScriptedGame();
  printSnapshot(g.snapshot());

  for (let turn = 0; turn < 9; turn++) {
    const state = g.snapshot();
    const slot = state.turnIndex;
    const placements = scriptedPlacements(state);
    const result = g.submitMove(slot, placements);
    if (!result.ok) throw new Error(`Demo move ${turn + 1} failed: ${result.error.kind}`);
    printSnapshot(g.snapshot());

    if (turn === 2) {
      const helper: Slot = slot === 0 ? 1 : 0;
      console.log(`[ASSIST] ${state.players[slot].name} credits ${state.players[helper].name}`);
      const assist = g.giveAssist(helper);
      if (!assist.ok) throw new Error(`Demo assist failed: ${assist.error.kind}`);

      console.log(`[REVERT] ${state.players[slot].name} reverts the move`);
      g.revertLastTurn(slot);
      printSnapshot(g.snapshot());

      console.log(`[RE-SUBMIT] ${state.players[slot].name} re-submits`);
      const replay = g.submitMove(slot, placements);
      if (!replay.ok) throw new Error(`Demo replay failed: ${replay.error.kind}`);
      printSnapshot(g.snapshot());
    }
  }

  g.endGame(0);
  const final = g.snapshot();
  console.log('\n=== Final scores ===');
  const sorted = [...final.players].sort((a, b) => b.score - a.score);
  for (const p of sorted) console.log(`  ${p.name.padEnd(8)} ${p.score}`);
  console.log(`Winner: ${sorted[0]!.name}`);

  // Per-game badges
  console.log('\n=== Badges ===');
  const scoresMap: Record<Slot, number> = {
    0: final.players[0]!.score,
    1: final.players[1]!.score,
    2: final.players[2]!.score,
  };
  const endBadges = endGameBadges(final.events, scoresMap);
  const perMoveTotals: Record<Slot, Record<string, number>> = { 0: {}, 1: {}, 2: {} };
  for (const e of final.events) {
    if (e.kind !== 'move') continue;
    for (const b of perMoveBadges(e)) {
      perMoveTotals[e.slot][b] = (perMoveTotals[e.slot][b] ?? 0) + 1;
    }
  }
  for (const slot of [0, 1, 2] as const) {
    const live = Object.entries(perMoveTotals[slot]).map(([k, v]) => `${k}×${v}`).join(', ');
    const end = endBadges[slot].join(', ');
    console.log(`  Slot ${slot} (${final.players[slot]!.name}) badges: end=[${end}] live=[${live}]`);
  }

  // Print events array for verification
  console.log('\n=== Event log ===');
  for (const evt of final.events) {
    if (evt.kind === 'move') {
      console.log(`move: slot=${evt.slot}, score=${evt.totalScore}, words=${evt.wordsFormed.map((w) => w.word).join(',')}`);
    } else if (evt.kind === 'assist') {
      console.log(`assist: helper=${evt.helperSlot}, points=${evt.points}`);
    } else if (evt.kind === 'pass') {
      console.log(`pass: slot=${evt.slot}`);
    } else if (evt.kind === 'endGame') {
      console.log(`endGame: slot=${evt.slot}, cause=${evt.cause}`);
    } else {
      console.log(`${evt.kind}`);
    }
  }
}

main();
