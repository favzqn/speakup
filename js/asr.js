'use strict';

/**
 * ASR orchestrator.
 *
 * Priority:
 *   1. Web Speech API — instant, cloud, Chrome built-in
 *   2. vosk Worker    — offline, ~40 MB one-time download
 *   3. null           — heuristic-only scoring fallback
 */
class ASR {
  constructor({ modelUrl } = {}) {
    this._modelUrl = modelUrl;
    this._worker = null;
    this._state = 'idle'; // idle | loading | ready | error
    this._pendingTranscribe = null;
    this._webSpeechRec = null;
    this.onProgress = null; // ({ loaded, total, text }) => void
    this.onReady = null;    // () => void
    this.onError = null;    // (msg) => void
  }

  // ─── vosk model ───────────────────────────────────────────────────────────

  get isOfflineReady() { return this._state === 'ready'; }
  get isLoading()      { return this._state === 'loading'; }

  loadOfflineModel() {
    if (this._state !== 'idle') return;
    this._state = 'loading';
    this._worker = new Worker('js/asr-worker.js');

    this._worker.onmessage = ({ data }) => {
      if (data.type === 'ready') {
        this._state = 'ready';
        this.onReady?.();
      } else if (data.type === 'progress') {
        this.onProgress?.(data);
      } else if (data.type === 'result') {
        this._pendingTranscribe?.resolve(data.text);
        this._pendingTranscribe = null;
      } else if (data.type === 'error') {
        this._state = 'error';
        this._pendingTranscribe?.reject(new Error(data.message));
        this._pendingTranscribe = null;
        this.onError?.(data.message);
      }
    };

    this._worker.postMessage({ type: 'load', modelUrl: this._modelUrl });
  }

  transcribeOffline(audioBuffer) {
    if (!this.isOfflineReady) return Promise.resolve('');

    return new Promise((resolve, reject) => {
      // vosk-browser transfers the buffer — need a copy so caller's buffer survives
      const pcm = audioBuffer.getChannelData(0).slice();
      this._pendingTranscribe = { resolve, reject };
      this._worker.postMessage(
        { type: 'transcribe', audio: pcm, sampleRate: audioBuffer.sampleRate },
        [pcm.buffer]
      );

      // Safety timeout — low-end phones can be slow
      setTimeout(() => {
        if (this._pendingTranscribe) {
          this._pendingTranscribe.resolve('');
          this._pendingTranscribe = null;
        }
      }, 30000);
    });
  }

  // ─── Web Speech API ───────────────────────────────────────────────────────

  startWebSpeech(onLiveResult) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return Promise.reject(new Error('Web Speech API unavailable'));

    return new Promise((resolve, reject) => {
      const rec = new SR();
      rec.lang = 'en-US';
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      let finalText = '';
      let lastInterim = '';
      let started = false;

      rec.onstart  = () => { started = true; };
      rec.onerror  = e  => {
        if (!started) reject(new Error(e.error));
        else resolve((finalText || lastInterim).trim());
      };
      rec.onend    = ()  => resolve((finalText || lastInterim).trim());
      rec.onresult = e  => {
        let interim = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          if (e.results[i].isFinal) {
            finalText += e.results[i][0].transcript + ' ';
            lastInterim = '';
          } else {
            interim += e.results[i][0].transcript;
          }
        }
        if (interim) lastInterim = interim;
        onLiveResult?.((finalText + interim).trim());
      };

      try { rec.start(); } catch (e) { reject(e); return; }
      this._webSpeechRec = rec;
    });
  }

  stopWebSpeech() {
    this._webSpeechRec?.stop();
    this._webSpeechRec = null;
  }
}

window.ASR = ASR;
