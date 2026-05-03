'use strict';

/**
 * Scores a recording against an expected phrase.
 *
 * If a transcript is available (from Web Speech API or vosk):
 *   - Word Error Rate (WER) comparison: 60%
 *   - Duration match: 25%
 *   - Volume: 15%
 *
 * Without transcript (heuristic only):
 *   - Duration: 45%, Volume: 30%, Speech coverage: 25%
 */
function scoreRecording({ transcript, expectedText, audioBuffer, expectedDurationMs }) {
  const pcm = audioBuffer.getChannelData(0);
  const actualDurationMs = audioBuffer.duration * 1000;
  const rms = computeRMS(pcm);
  const speechRatio = computeSpeechRatio(pcm, 0.015);

  // No speech detected at all
  if (rms < 0.005 || speechRatio < 0.08) {
    return {
      score: 0,
      emoji: '🔇',
      message: "We couldn't hear you. Try speaking louder or closer to the mic.",
      wordResults: null,
    };
  }

  const durationScore = scoreDuration(actualDurationMs, expectedDurationMs);
  const volumeScore = Math.min(100, (rms / 0.04) * 100);

  if (transcript && expectedText) {
    const { wordScore, wordResults } = compareWords(transcript, expectedText);
    const final = Math.round(wordScore * 0.60 + durationScore * 0.25 + volumeScore * 0.15);
    return {
      score: clamp(final),
      ...buildFeedback(final, wordResults, durationScore, actualDurationMs, expectedDurationMs),
      wordResults,
    };
  }

  // Heuristic only
  const coverageScore = Math.min(100, (speechRatio / 0.45) * 100);
  const final = Math.round(durationScore * 0.45 + volumeScore * 0.30 + coverageScore * 0.25);
  return {
    score: clamp(final),
    ...heuristicFeedback(final, durationScore, volumeScore, actualDurationMs, expectedDurationMs),
    wordResults: null,
  };
}

// ─── Word comparison ────────────────────────────────────────────────────────

function compareWords(actual, expected) {
  const aWords = normalise(actual);
  const eWords = normalise(expected);

  // Dynamic programming alignment (simple WER)
  const dist = levenshteinWords(aWords, eWords);
  const wordScore = Math.max(0, Math.round((1 - dist / Math.max(eWords.length, 1)) * 100));

  // Build per-word result for UI highlighting
  const wordResults = alignWords(aWords, eWords);

  return { wordScore, wordResults };
}

function normalise(text) {
  return text
    .toLowerCase()
    .replace(/[^\w\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
}

/**
 * Levenshtein distance on word arrays.
 */
function levenshteinWords(a, b) {
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, (_, i) =>
    Array.from({ length: n + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0))
  );
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = a[i - 1] === b[j - 1]
        ? dp[i - 1][j - 1]
        : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  return dp[m][n];
}

/**
 * Returns array of { word, status: 'correct'|'wrong'|'missing' }
 * based on Levenshtein alignment of actual → expected words.
 */
function alignWords(actual, expected) {
  const m = actual.length, n = expected.length;
  const dp = Array.from({ length: m + 1 }, (_, i) =>
    Array.from({ length: n + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0))
  );
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = actual[i - 1] === expected[j - 1]
        ? dp[i - 1][j - 1]
        : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }

  const results = [];
  let i = m, j = n;
  while (j > 0) {
    if (i > 0 && actual[i - 1] === expected[j - 1]) {
      results.unshift({ word: expected[j - 1], status: 'correct' });
      i--; j--;
    } else if (i > 0 && j > 0 && dp[i - 1][j - 1] <= dp[i - 1][j] && dp[i - 1][j - 1] <= dp[i][j - 1]) {
      results.unshift({ word: expected[j - 1], status: 'wrong' });
      i--; j--;
    } else {
      results.unshift({ word: expected[j - 1], status: 'missing' });
      j--;
    }
  }
  return results;
}

// ─── Audio helpers ───────────────────────────────────────────────────────────

function computeRMS(samples) {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / Math.max(samples.length, 1));
}

function computeSpeechRatio(samples, threshold) {
  const FRAME = 512;
  let speech = 0, total = 0;
  for (let i = 0; i < samples.length; i += FRAME) {
    if (computeRMS(samples.subarray(i, i + FRAME)) > threshold) speech++;
    total++;
  }
  return total > 0 ? speech / total : 0;
}

function scoreDuration(actualMs, expectedMs) {
  const r = actualMs / Math.max(expectedMs, 300);
  if (r >= 0.65 && r <= 1.5) return Math.round(100 - Math.abs(1 - r) * 50);
  if (r < 0.65) return Math.round(Math.max(0, (r / 0.65) * 70));
  return Math.round(Math.max(0, (3.0 - r) / 1.5 * 70));
}

function clamp(v) { return Math.max(0, Math.min(100, v)); }

// ─── Feedback builders ───────────────────────────────────────────────────────

function buildFeedback(score, wordResults, durationScore, actualMs, expectedMs) {
  const missing = wordResults ? wordResults.filter(w => w.status === 'missing') : [];
  const r = actualMs / Math.max(expectedMs, 300);

  if (score >= 85) return { emoji: '⭐', message: 'Excellent! Every word was clear.' };
  if (score >= 70) return { emoji: '👍', message: missing.length ? `Watch these words: ${missing.map(w => '"' + w.word + '"').join(', ')}` : 'Good! Keep practicing.' };

  if (missing.length > 0) {
    return { emoji: '💬', message: `Missed: ${missing.map(w => '"' + w.word + '"').join(', ')}. Listen again and try.` };
  }
  if (durationScore < 50 && r < 0.65) return { emoji: '⚡', message: 'Too short — try saying the full phrase.' };
  if (durationScore < 50 && r > 1.5) return { emoji: '🐢', message: 'Try to match the speed of the example.' };
  return { emoji: '🎯', message: 'Keep going! Listen to the example once more, then retry.' };
}

function heuristicFeedback(score, durationScore, volumeScore, actualMs, expectedMs) {
  const r = actualMs / Math.max(expectedMs, 300);
  if (score >= 80) return { emoji: '⭐', message: 'Great effort!' };
  if (volumeScore < 30) return { emoji: '📢', message: 'Speak louder and more clearly.' };
  if (r < 0.5) return { emoji: '⚡', message: 'Too short — try saying the full phrase.' };
  if (r > 2.0) return { emoji: '🐢', message: 'Try to speak at a more natural pace.' };
  if (score >= 55) return { emoji: '👍', message: 'Good effort! Listen and try again.' };
  return { emoji: '🎯', message: 'Listen to the example first, then repeat.' };
}

window.Scorer = { scoreRecording };
