'use strict';

/**
 * Recorder — wraps MediaRecorder + AudioContext.
 * Call init() once to get microphone permission.
 * Call start() / stop() for each phrase attempt.
 * onStop(audioBuffer) fires after each stop.
 */
class Recorder {
  constructor() {
    this.stream = null;
    this.audioCtx = null;
    this.mediaRecorder = null;
    this.analyser = null;
    this._src = null;
    this._levelBuf = null;
    this.chunks = [];
    this.isRecording = false;
    this._stopTimer = null;
    this.onStop = null;   // (AudioBuffer) => void
    this.onError = null;  // (Error) => void
  }

  async init() {
    if (this.stream) return; // already granted
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          sampleRate: { ideal: 16000 },
        },
      });
      this.audioCtx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 16000 });
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 256;
      this._src = this.audioCtx.createMediaStreamSource(this.stream);
      this._src.connect(this.analyser); // analyser only, not destination — no feedback
    } catch {
      throw new Error('Microphone access denied. Tap Allow when prompted.');
    }
  }

  /** Current input level, 0..~1 RMS from the mic. */
  getLevel() {
    if (!this.analyser) return 0;
    if (!this._levelBuf) this._levelBuf = new Uint8Array(this.analyser.fftSize);
    this.analyser.getByteTimeDomainData(this._levelBuf);
    let sum = 0;
    for (let i = 0; i < this._levelBuf.length; i++) {
      const v = (this._levelBuf[i] - 128) / 128;
      sum += v * v;
    }
    return Math.sqrt(sum / this._levelBuf.length);
  }

  start(maxMs = 10000) {
    if (this.isRecording) return;
    if (!this.stream) throw new Error('Call init() first');

    this.chunks = [];
    this.isRecording = true;

    if (this.audioCtx.state === 'suspended') this.audioCtx.resume();

    const mime = Recorder._mime();
    this.mediaRecorder = new MediaRecorder(this.stream, mime ? { mimeType: mime } : {});
    this.mediaRecorder.ondataavailable = e => { if (e.data.size > 0) this.chunks.push(e.data); };
    this.mediaRecorder.onstop = async () => {
      this.isRecording = false;
      try {
        const blob = new Blob(this.chunks, { type: this.mediaRecorder.mimeType });
        const buf = await blob.arrayBuffer();
        const audioBuf = await this.audioCtx.decodeAudioData(buf);
        if (this.onStop) this.onStop(audioBuf);
      } catch (e) {
        if (this.onError) this.onError(e);
      }
    };

    this.mediaRecorder.start(100);
    this._stopTimer = setTimeout(() => this.stop(), maxMs);
  }

  stop() {
    clearTimeout(this._stopTimer);
    this._stopTimer = null;
    if (this.mediaRecorder && this.isRecording) this.mediaRecorder.stop();
  }

  destroy() {
    this.stop();
    this.stream?.getTracks().forEach(t => t.stop());
    this.audioCtx?.close();
    this.stream = null;
    this.audioCtx = null;
  }

  static _mime() {
    const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
    return candidates.find(t => MediaRecorder.isTypeSupported(t)) || '';
  }
}

// ─── Speech synthesis ────────────────────────────────────────────────────────

function speak(text, onEnd) {
  if (!window.speechSynthesis) { onEnd?.(); return; }
  window.speechSynthesis.cancel();

  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-US';
  u.rate = 0.82;
  u.pitch = 1.0;

  const voices = window.speechSynthesis.getVoices();
  const en = voices.find(v => v.lang === 'en-US' && !v.localService)
    || voices.find(v => v.lang.startsWith('en'));
  if (en) u.voice = en;

  u.onend = () => onEnd?.();
  u.onerror = () => onEnd?.();
  window.speechSynthesis.speak(u);
}

// Ensure voices load on first call (Chrome lazy-loads them)
if (window.speechSynthesis) {
  window.speechSynthesis.getVoices();
  window.speechSynthesis.addEventListener('voiceschanged', () => window.speechSynthesis.getVoices());
}

window.Recorder = Recorder;
window.speak = speak;
