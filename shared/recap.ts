import type { GameEvent, Slot } from './types.js';

type PlayedWord = { word: string; slot: Slot };
type AssistTotal = { helperSlot: Slot; helpedSlot: Slot | null; points: number };

export function summarizeGame(events: GameEvent[]) {
  const played = new Map<string, PlayedWord>();
  const offDictionary = new Map<string, PlayedWord>();
  const assists = new Map<string, AssistTotal>();

  for (const event of events) {
    if (event.kind === 'move') {
      for (const { word } of event.wordsFormed) {
        const normalized = word.toUpperCase();
        const key = `${event.slot}:${normalized}`;
        const entry = { word: normalized, slot: event.slot };
        if (!played.has(key)) played.set(key, entry);
        if (event.dictionaryWarnings?.includes(normalized)) offDictionary.set(key, entry);
      }
    }
    if (event.kind === 'assist') {
      const helpedSlot = event.helpedSlot ?? null;
      const key = `${event.helperSlot}:${helpedSlot}`;
      const total = assists.get(key) ?? { helperSlot: event.helperSlot, helpedSlot, points: 0 };
      total.points += event.points;
      assists.set(key, total);
    }
  }

  const words = [...played.values()];
  const maxLength = words.reduce((max, { word }) => Math.max(max, word.length), 0);
  return {
    longest: words.filter(({ word }) => word.length === maxLength),
    offDictionary: [...offDictionary.values()],
    words: [...new Set(words.map(({ word }) => word))],
    assists: [...assists.values()].sort((a, b) => b.points - a.points),
  };
}
