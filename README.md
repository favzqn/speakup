# SpeakUp 🎙️

**Free, offline-first English speaking practice app** — designed for low-end Android devices and low-connectivity environments (rural Indonesia and similar).

🔗 **[speakup.fauzan08fauzan.workers.dev](https://speakup.fauzan08fauzan.workers.dev)**

---

## What it does

1. Select a lesson (Greetings, Shopping, Health, Travel, and more)
2. Tap **Listen** to hear the phrase
3. Tap **Record** and repeat the phrase
4. Get instant feedback — score, word-level diff, and what you actually said

No account. No backend. No cost.

## Features

- **8 lessons · 64 phrases** with Indonesian translations and pronunciation hints
- **Word-level feedback** — see exactly which words you got right or missed
- **Free Talk mode** — speak freely and see live transcription
- **Streak tracking** — daily goal with 5-phrase target
- **Offline-first PWA** — install to home screen, works without internet after setup
- **Offline speech recognition** — downloads a ~40 MB model once for offline use
- **Slow playback** — 🐢 button plays phrases at 0.6× speed

## How scoring works

When you record, the app compares what you said to the expected phrase:

| What's measured | Weight |
|----------------|--------|
| Word accuracy (which words you said correctly) | 60% |
| Duration match (too fast / too slow) | 25% |
| Volume / clarity | 15% |

Speech recognition uses the Web Speech API when online, and a local vosk model when offline.

## Lessons

Edit `lessons/beginner.json` to add phrases:

```json
{
  "text": "The English phrase",
  "translation": "Terjemahan bahasa Indonesia",
  "phonetic": "thuh ING-lish FRAYZ",
  "expectedDurationMs": 2000
}
```

## Limitations

- Phoneme-level pronunciation accuracy is not measured
- Offline model accuracy is lower on heavy accents (~85% vs ~97% online)
- Text-to-speech voice quality varies by device
