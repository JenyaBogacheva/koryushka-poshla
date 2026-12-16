import type { GameState, Slot } from './types.js';

export function canRevertPlacedMove(state: GameState, slot: Slot): boolean {
  if (state.phase !== 'playing' || !state.players[slot].canRevert) return false;
  for (let i = state.events.length - 1; i >= 0; i--) {
    const event = state.events[i]!;
    if (event.kind !== 'assist') return event.kind === 'move' && event.slot === slot;
  }
  return false;
}
