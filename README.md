# SpeakUp – English Speaking Practice

Offline-first PWA for practicing spoken English. Designed for low-end Android devices and low-connectivity environments (rural Indonesia and similar).

## How it works

1. User selects a lesson and phrase
2. Taps **Listen** → `speechSynthesis` speaks the phrase aloud
3. Taps **Record** → two things start in parallel:
   - `MediaRecorder` captures audio buffer
   - `SpeechRecognition` (Web Speech API) transcribes in real-time
4. User taps **Stop**
5. App scores the attempt:
   - **If online**: Web Speech API transcript → Word Error Rate comparison + duration/volume heuristics
   - **If offline**: vosk-browser worker transcribes locally → same scoring
   - **If vosk not loaded**: heuristic-only score (duration + volume)
6. Feedback shown: score 0–100, word-level diff, plain-English hint

## ASR layers

| Layer | When | Size |
|-------|------|------|
| Web Speech API | Online, Chrome | 0 MB |
| vosk-browser + small model | Offline | ~40 MB (downloaded once) |
| Heuristic only | Always | 0 MB |

## Run locally

```bash
# Any static server works — must be HTTPS or localhost for mic access
npx serve .
# or
python3 -m http.server 8080
```

Open http://localhost:8080 in Chrome (microphone access requires secure context).

## Deploy

**Cloudflare Pages** (recommended — free, HTTPS, global CDN):
```bash
# Connect your GitHub repo at dash.cloudflare.com → Pages → Connect to Git
# Build command: (none)
# Output directory: /
```

**GitHub Pages**:
```bash
git init && git add . && git commit -m "init"
gh repo create speakup --public --push
# Enable Pages in repo Settings → Pages → main branch / root
```

## Bundle size

| Asset | Size |
|-------|------|
| HTML + CSS + JS | ~28 KB |
| Lesson JSON | ~4 KB |
| SVG icon | ~1 KB |
| vosk.js (CDN) | ~1.5 MB (cached) |
| Vosk model | ~40 MB (cached after first use) |

First load (online): ~42 MB downloaded once, then fully offline.

## Add lessons

Edit `lessons/beginner.json`. Each phrase needs:
```json
{
  "text": "The English phrase",
  "translation": "Terjemahan dalam bahasa Indonesia",
  "expectedDurationMs": 2000
}
```

`expectedDurationMs` = rough duration of a native speaker saying the phrase at natural speed. Used to score whether the user spoke too fast/slow.

## Known limitations

- Pronunciation accuracy (whether specific phonemes are correct) is not measured — that requires phoneme-level alignment
- vosk `en-us-small` model has ~85% word accuracy on clear speech; accented speech lower
- `speechSynthesis` voice quality varies by device; no pre-recorded audio is bundled
