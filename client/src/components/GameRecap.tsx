import { useState } from 'react';
import { summarizeGame } from '@shared/recap.js';
import type { GameEvent, Slot } from '@shared/types';
import { fishForSlot } from '../fish.js';

type Props = {
  events: GameEvent[];
  players: { slot: Slot; name: string }[];
  startedAt: number | null;
};

export function GameRecap({ events, players, startedAt }: Props) {
  const recap = summarizeGame(events);
  const storageKey = startedAt === null ? null : `scrabble.funny-word.${startedAt}`;
  const [choice, setChoice] = useState(() => {
    try { return storageKey === null ? '' : localStorage.getItem(storageKey) ?? ''; }
    catch { return ''; }
  });
  const selected = recap.words.includes(choice) ? choice : '';
  const name = (slot: Slot) => players.find((player) => player.slot === slot)?.name || `Игрок ${slot + 1}`;

  function pick(word: string) {
    setChoice(word);
    if (storageKey === null) return;
    try {
      if (word === '') localStorage.removeItem(storageKey);
      else localStorage.setItem(storageKey, word);
    } catch { /* Keep the choice for this visit if storage is unavailable. */ }
  }

  return (
    <section className="space-y-4 rounded-2xl p-4 text-left" style={{ background: 'var(--color-panel)' }}>
      <h2 className="font-heading text-2xl font-bold">Улов партии 🐟</h2>
      {recap.words.length === 0 && <p className="text-sm text-ink-soft">В этой партии слов ещё не сыграли.</p>}
      {recap.longest.length > 0 && (
        <div>
          <h3 className="font-heading text-lg font-bold">Самые длинные · {recap.longest[0]!.word.length} букв</h3>
          <ul className="mt-1 flex flex-wrap gap-2">
            {recap.longest.map(({ word, slot }) => (
              <li key={`${slot}-${word}`} className="rounded-lg px-2 py-1 text-sm" style={{ background: fishForSlot(slot).soft }}>
                <strong>{word}</strong> · {name(slot)}
              </li>
            ))}
          </ul>
        </div>
      )}
      {recap.offDictionary.length > 0 && (
        <div>
          <h3 className="font-heading text-lg font-bold">За пределами словаря</h3>
          <ul className="mt-1 space-y-1 text-sm">
            {recap.offDictionary.map(({ word, slot }) => (
              <li key={`${slot}-${word}`}><strong>{word}</strong> · {name(slot)}</li>
            ))}
          </ul>
        </div>
      )}
      {recap.assists.length > 0 && (
        <div>
          <h3 className="font-heading text-lg font-bold">Кто кому помог</h3>
          <ul className="mt-1 space-y-1 text-sm">
            {recap.assists.map(({ helperSlot, helpedSlot, points }) => (
              <li key={`${helperSlot}-${helpedSlot}`}>
                <strong>{name(helperSlot)}</strong> → {helpedSlot === null ? 'игрок не записан' : name(helpedSlot)} · +{points}
              </li>
            ))}
          </ul>
        </div>
      )}
      {recap.words.length > 0 && (
        <label className="block">
          <span className="font-heading block text-lg font-bold">Самое смешное слово</span>
          <select value={selected} onChange={(e) => pick(e.target.value)} className="mt-1 w-full rounded-lg border border-ink/15 bg-white/70 px-2 py-1 text-sm">
            <option value="">Мой выбор…</option>
            {recap.words.map((word) => <option key={word}>{word}</option>)}
          </select>
        </label>
      )}
    </section>
  );
}
