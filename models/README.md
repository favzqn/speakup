# Vosk model

The offline ASR model is loaded at runtime from:
  https://alphacephei.com/vosk/models/vosk-model-small-en-us-0.15.tar.gz

It is ~40 MB, downloads on first use, and is cached by the service worker.

If you want to self-host (recommended for production):

1. Download: https://alphacephei.com/vosk/models/vosk-model-small-en-us-0.15.zip
2. Place the .tar.gz here as `vosk-model-small-en-us.tar.gz`
3. In js/app.js change modelUrl to `/models/vosk-model-small-en-us.tar.gz`
4. Add `/models/vosk-model-small-en-us.tar.gz` to the PRECACHE list in sw.js

GitHub Pages note: files >100 MB are blocked. 40 MB is fine.
Cloudflare Pages note: no file size limit for assets.
