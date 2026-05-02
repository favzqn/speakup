/**
 * Web Worker: offline ASR via vosk-browser.
 *
 * Messages IN:
 *   { type: 'load', modelUrl: string }
 *   { type: 'transcribe', audio: Float32Array, sampleRate: number }
 *
 * Messages OUT:
 *   { type: 'progress', loaded: number, total: number, text: string }
 *   { type: 'ready' }
 *   { type: 'result', text: string }
 *   { type: 'error', message: string }
 */

importScripts('/js/vosk.js');

let recognizer = null;

async function loadModel(modelUrl) {
  try {
    postMessage({ type: 'progress', loaded: 0, total: 1, text: 'Downloading model…' });

    // vosk-browser exposes Vosk global after importScripts
    const model = await Vosk.createModel(modelUrl);

    recognizer = new model.KaldiRecognizer(16000);

    // vosk-browser fires result events when acceptWaveform is called
    recognizer.on('result', msg => {
      const text = (msg.result && msg.result.text) || '';
      postMessage({ type: 'result', text: text.trim() });
    });

    recognizer.on('partialresult', msg => {
      // not used for batch transcription but good to handle
    });

    postMessage({ type: 'ready' });
  } catch (e) {
    postMessage({ type: 'error', message: e.message || 'Failed to load vosk model' });
  }
}

function transcribe(audio, sampleRate) {
  if (!recognizer) {
    postMessage({ type: 'error', message: 'Model not ready' });
    return;
  }

  try {
    const pcm = sampleRate !== 16000 ? resample(audio, sampleRate, 16000) : audio;

    // acceptWaveform triggers the 'result' event synchronously or near-sync
    recognizer.acceptWaveform(pcm);

    // Force final result flush
    const final = recognizer.retrieveFinalResult();
    const text = (final && final.text) || (final && final.result && final.result.text) || '';

    // If retrieveFinalResult returned something, use it; otherwise result event already fired
    if (text.trim()) {
      postMessage({ type: 'result', text: text.trim() });
    }
  } catch (e) {
    postMessage({ type: 'error', message: e.message });
  }
}

function resample(input, fromRate, toRate) {
  if (fromRate === toRate) return input;
  const ratio = fromRate / toRate;
  const out = new Float32Array(Math.round(input.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    out[i] = idx + 1 < input.length
      ? input[idx] * (1 - frac) + input[idx + 1] * frac
      : input[idx];
  }
  return out;
}

self.onmessage = ({ data }) => {
  if (data.type === 'load')       loadModel(data.modelUrl);
  else if (data.type === 'transcribe') transcribe(data.audio, data.sampleRate);
};
