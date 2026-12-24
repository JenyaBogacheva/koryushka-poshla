import { describe, expect, it, vi } from 'vitest';
import { createWordChecker } from '../server/wordCheck.js';

const typo = {
  correction: 'КОТ',
  wordClass: 'существительное',
  definition: 'Домашнее животное семейства кошачьих.',
  strict: 'Нет, в запросе опечатка.',
  house: 'Исправьте написание на «кот».',
};
const deity = {
  correction: null,
  wordClass: 'имя собственное',
  definition: 'Египетский бог погребальных обрядов.',
  strict: 'Нет, имя собственное.',
  house: 'Можно по договорённости.',
};
function response(analysis: unknown) {
  return Response.json({
    status: 'completed',
    output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(analysis) }] }],
  });
}

describe('Russian word checker', () => {
  it('returns a likely correction and definition, with separate rule assessments', async () => {
    const transport = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => response(typo));
    const check = createWordChecker({ apiKey: 'test', fetch: transport });
    const [first, second] = await Promise.all([check(' кото '), check('КОТО')]);
    expect(first).toMatchObject({ ok: true, word: 'КОТО', analysis: typo });
    expect(second).toEqual(first);
    expect(await check('КОТО')).toEqual(first);
    expect(transport).toHaveBeenCalledTimes(1);
    const [, init] = transport.mock.calls[0]!;
    expect(JSON.parse(String(init?.body))).toMatchObject({ input: 'КОТО', store: false, text: { format: { strict: true } } });
  });

  it('can explain a proper name outside the strict rules', async () => {
    const check = createWordChecker({ apiKey: 'test', fetch: async () => response(deity) });
    expect(await check('Анубис')).toMatchObject({ ok: true, analysis: deity });
  });

  it('can fall back to the local dictionary when OpenAI is unavailable', async () => {
    const missing = createWordChecker({});
    expect(await missing('кот')).toEqual({
      ok: true, word: 'КОТ', dictionary: 'exact', analysis: null, status: 'unconfigured',
    });
    const failing = createWordChecker({ apiKey: 'test', fetch: async () => response({ unexpected: true }) });
    expect(await failing('кот')).toMatchObject({ ok: true, dictionary: 'exact', analysis: null, status: 'unavailable' });
  });

  it('rejects invalid input without spending a request', async () => {
    const transport = vi.fn(async () => response(typo));
    const check = createWordChecker({ apiKey: 'test', fetch: transport });
    expect(await check('Кот и пёс')).toEqual({ ok: false, reason: 'invalid-word' });
    expect(await check(null)).toEqual({ ok: false, reason: 'invalid-word' });
    expect(transport).not.toHaveBeenCalled();
  });
});
