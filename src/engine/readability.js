/**
 * Real Quantitative Readability Engine (Flesch-Kincaid Grade Level & Reading Ease)
 * Quantifies the health-literacy gap between dense FDA SPL package inserts (typically Grade 13–16)
 * and MedVerity's plain-language verified summaries (typically Grade 6–8).
 */

export function countSyllables(word) {
  const clean = String(word || '')
    .toLowerCase()
    .replace(/[^a-z]/g, '');
  if (!clean) return 0;
  if (clean.length <= 3) return 1;

  const trimmed = clean
    .replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '')
    .replace(/^y/, '');
  const groups = trimmed.match(/[aeiouy]{1,2}/g);
  return Math.max(1, groups ? groups.length : 1);
}

export function analyzeReadability(text) {
  const cleaned = String(text || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) {
    return {
      words: 0,
      sentences: 0,
      syllables: 0,
      fkGrade: 0,
      readingEase: 0,
      levelLabel: 'Unavailable',
    };
  }

  const sentences = Math.max(
    1,
    cleaned.split(/[.!?]+(?:\s|$)/).filter((s) => s.trim().length > 2).length
  );
  const wordTokens = cleaned.match(/[A-Za-z0-9]+(?:[-'][A-Za-z0-9]+)*/g) || [];
  const words = Math.max(1, wordTokens.length);
  const syllables = wordTokens.reduce((acc, w) => acc + countSyllables(w), 0);

  const wordsPerSentence = words / sentences;
  const syllablesPerWord = syllables / words;

  const rawGrade = 0.39 * wordsPerSentence + 11.8 * syllablesPerWord - 15.59;
  const fkGrade = Math.max(1, Math.min(20, Number(rawGrade.toFixed(1))));

  const rawEase = 206.835 - 1.015 * wordsPerSentence - 84.6 * syllablesPerWord;
  const readingEase = Math.max(0, Math.min(100, Number(rawEase.toFixed(1))));

  let levelLabel = 'Plain (Grade 6–8)';
  if (fkGrade >= 13) levelLabel = 'Clinical / Post-Grad';
  else if (fkGrade >= 10) levelLabel = 'High School / Technical';
  else if (fkGrade >= 8.5) levelLabel = 'Standard Adult';

  return { words, sentences, syllables, fkGrade, readingEase, levelLabel };
}

export function compareReadability(fdaRawText, plainSummaryText) {
  const fda = analyzeReadability(fdaRawText);
  const plain = analyzeReadability(plainSummaryText);

  if (fda.words < 10 || plain.words < 5) {
    return { fda, plain, gradeDrop: 0, reductionPct: 0, hasComparison: false };
  }

  const gradeDrop = Number((fda.fkGrade - plain.fkGrade).toFixed(1));
  const reductionPct = fda.fkGrade > 0 ? Math.round((gradeDrop / fda.fkGrade) * 100) : 0;
  return { fda, plain, gradeDrop, reductionPct, hasComparison: true };
}
