import type { GameState } from './types.js';

export function tradesRemaining({ events, settings, turnIndex }: GameState): number {
  let remaining = settings.maxTradesPerTurn;
  for (let i = events.length - 1; i >= 0; i--) {
    const event = events[i]!;
    if (event.kind === 'move' || event.kind === 'pass' || event.kind === 'drawForOrder'
      || (event.kind === 'redraw' && event.reason === 'swapAll')) break;
    if (event.kind === 'swap' && event.fromSlot === turnIndex) remaining--;
  }
  return Math.max(0, remaining);
}
