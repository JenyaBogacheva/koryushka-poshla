import { useEffect, useState } from 'react';
import { useGameStore } from '../store.js';
import { send } from '../ws.js';

let nextRequestId = 0;

const dictionaryText = {
  exact: 'Есть в игровом словаре',
  substitution: 'Есть в словаре с учётом замен букв',
  missing: 'В игровом словаре не найдено',
};
const statusText = {
  unconfigured: 'Доступна проверка по игровому словарю.',
  unavailable: 'Справка временно недоступна. Можно попробовать ещё раз.',
  busy: 'Слишком много запросов. Попробуй через минуту.',
};

export function WordChecker() {
  const [word, setWord] = useState('');
  const [requestId, setRequestId] = useState<number | null>(null);
  const result = useGameStore((s) => s.wordCheckReply?.requestId === requestId ? s.wordCheckReply.result : null);
  const [timedOut, setTimedOut] = useState<number | null>(null);
  const loading = requestId !== null && result === null && timedOut !== requestId;
  const analysis = result?.ok ? result.analysis : null;

  useEffect(() => {
    if (requestId === null || result !== null) return;
    const timer = setTimeout(() => setTimedOut(requestId), 14_000);
    return () => clearTimeout(timer);
  }, [requestId, result]);

  return (
    <details className="rounded-2xl p-4" style={{ background: 'var(--color-panel)' }}>
      <summary className="font-heading cursor-pointer text-lg font-bold">Проверить слово</summary>
      <form className="mt-2 flex flex-wrap gap-2" onSubmit={(event) => {
        event.preventDefault();
        if (!word.trim()) return;
        const id = ++nextRequestId;
        setRequestId(id);
        send({ type: 'checkWord', requestId: id, word });
      }}>
        <input
          aria-label="Слово для проверки"
          value={word}
          maxLength={40}
          placeholder="например, Анубис"
          onChange={(event) => { setRequestId(null); setWord(event.target.value); }}
          className="min-w-0 flex-1 rounded-lg border border-ink/15 bg-white/70 px-2 py-1"
        />
        <button type="submit" disabled={loading || !word.trim()} className="rounded-full bg-ink/10 px-3 py-1 disabled:opacity-40">
          Проверить
        </button>
      </form>
      <div aria-live="polite" className="mt-2 space-y-2 text-sm">
        {loading && <p>Проверяем…</p>}
        {requestId !== null && timedOut === requestId && !result && <p>Ответ не пришёл. Попробуй ещё раз.</p>}
        {result?.ok === false && <p>Введи одно слово русскими буквами. Допустим дефис.</p>}
        {result?.ok && (
          <>
            <p><strong>{result.word}</strong> · {dictionaryText[result.dictionary]}</p>
            {result.status !== 'complete' && <p>{statusText[result.status]}</p>}
          </>
        )}
        {analysis && (
          <>
            {analysis.correction && <p>Возможно, имелось в виду <strong>{analysis.correction}</strong>.</p>}
            {analysis.wordClass && <p className="italic">{analysis.wordClass}</p>}
            {analysis.definition && <p>{analysis.definition}</p>}
            <p><strong>Строгие правила.</strong> {analysis.strict}</p>
            <p><strong>Семейные правила.</strong> {analysis.house}</p>
            <p className="text-ink-soft">Справка GPT. Решение остаётся за игроками.</p>
          </>
        )}
      </div>
    </details>
  );
}
