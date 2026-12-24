export type DictionaryMatch = 'exact' | 'substitution' | 'missing';

export type WordAnalysis = {
  correction: string | null;
  wordClass: string | null;
  definition: string | null;
  strict: string;
  house: string;
};

export type WordCheckResult =
  | { ok: false; reason: 'invalid-word' }
  | {
      ok: true;
      word: string;
      dictionary: DictionaryMatch;
      analysis: WordAnalysis | null;
      status: 'complete' | 'unconfigured' | 'unavailable' | 'busy';
    };

export type WordCheckReply = { type: 'wordCheckResult'; requestId: number; result: WordCheckResult };
