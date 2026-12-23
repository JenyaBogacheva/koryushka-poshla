import { RACK_SIZE } from './types.js';
import type { GameState } from './types.js';

export const SWAP_COST = 5;
export const PURCHASE_COST = 10;
export const TILE_OWNER_REWARD = 5;

export function purchaseSellerReward(hasReplacement: boolean): number {
  return hasReplacement ? TILE_OWNER_REWARD : PURCHASE_COST;
}

function acceptedThisTurn({ events, turnIndex }: GameState, kind: 'swap' | 'tilePurchase'): number {
  let count = 0;
  for (let i = events.length - 1; i >= 0; i--) {
    const event = events[i]!;
    if (event.kind === 'move' || event.kind === 'pass' || event.kind === 'drawForOrder'
      || (event.kind === 'redraw' && event.reason === 'swapAll')) break;
    if (event.kind === kind && event.fromSlot === turnIndex) count++;
  }
  return count;
}

export function tradesRemaining(state: GameState): number {
  return Math.max(0, state.settings.maxTradesPerTurn - acceptedThisTurn(state, 'swap'));
}

export function purchasesRemaining(state: GameState): number {
  const limit = state.settings.maxPurchasesPerTurn;
  const remaining = limit - acceptedThisTurn(state, 'tilePurchase');
  const space = RACK_SIZE + limit - state.players[state.turnIndex].rack.length;
  return Math.max(0, Math.min(remaining, space));
}
