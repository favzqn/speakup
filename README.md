# SpeakUp 🎙️

**Free, offline-first English speaking practice app** — designed for low-end Android devices and low-connectivity environments (rural Indonesia and similar).

🔗 **[speakup.pages.dev](https://speakup.pages.dev)**

---

## What it does

1. Select a lesson (Greetings, Shopping, Health, Travel, and more)
2. Tap **Listen** to hear the phrase via text-to-speech
3. Tap **Record** and repeat the phrase
4. Get instant feedback — score, word-level diff, and what you actually said

No account. No backend. No cost.

## Features

- **8 lessons · 64 phrases** with Indonesian translations and pronunciation hints
- **Word-level feedback** — see exactly which words you got right or missed
- **Free Talk mode** — speak freely and see live transcription
- **Streak tracking** — daily goal with 5-phrase target
- **Offline-first PWA** — install to home screen, works without internet after setup
- **Offline ASR** — downloads vosk speech model (~40 MB, once) for offline transcription
- **Slow playback** — 🐢 button plays phrases at 0.6× speed

## How ASR works

| Situation | Engine | Quality |
|-----------|--------|---------|
| Online | Web Speech API (Google) | Excellent |
| Offline (after model download) | vosk-browser (Kaldi) | Good |
| Offline (no model) | Heuristic (duration + volume) | Basic |

Scoring uses Word Error Rate comparison when a transcript is available, heuristics otherwise.

## Run locally

```bash
npx serve .
# open http://localhost:3000 in Chrome
```

Microphone requires HTTPS or localhost — `npx serve` works.

## Deploy

**Cloudflare Pages** (recommended):
- Connect `favzqn/speakup` repo at `dash.cloudflare.com`
- Build command: *(empty)*
- Output directory: `/`

**GitHub Pages:**
```bash
# Enable Pages in repo Settings → Pages → main / root
```

## Offline model setup

The vosk speech model is hosted in [GitHub Releases](https://github.com/favzqn/speakup/releases/tag/v1.0) (~40 MB). Users download it on first open by tapping **Download now** on the home screen. After that, fully offline.

## Add lessons

Edit `lessons/beginner.json`:

```json
{
  "text": "The English phrase",
  "translation": "Terjemahan bahasa Indonesia",
  "phonetic": "thuh ING-lish FRAYZ",
  "expectedDurationMs": 2000
}
```

`expectedDurationMs` — rough native speaker duration in ms. Used to score pacing.

## Stack

- Vanilla HTML/CSS/JS — no framework
- [vosk-browser](https://github.com/ccoreilly/vosk-browser) — offline ASR
- Web Speech API — online ASR
- Web Audio API — recording
- Service Worker — offline caching
- PWA — installable

## Limitations

- Pronunciation accuracy (phoneme-level) not measured — requires forced alignment
- vosk small model accuracy drops on heavy accents (~85% vs ~97% for Web Speech API)
- `speechSynthesis` voice quality varies by device
