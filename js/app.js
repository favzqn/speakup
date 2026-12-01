'use strict';

const App = (() => {
  // ─── State ────────────────────────────────────────────────────────────────
  let lessons = [];
  let lesson = null;
  let lessonIdx = 0;
  let phraseIdx = 0;
  let sessionScores = [];
  let recorder = null;
  let asr = null;
  let webSpeechPromise = null;
  let timerInterval = null;
  let recordStart = 0;
  let phoneticVisible = false;

  const S = { IDLE: 0, SPEAKING: 1, RECORDING: 2, ANALYZING: 3, FEEDBACK: 4 };
  let state = S.IDLE;

  const DAILY_GOAL = 5;

  // ─── DOM ──────────────────────────────────────────────────────────────────
  const $ = id => document.getElementById(id);
  const screens = ['home', 'lessons', 'practice', 'complete', 'freetalk'].reduce(
    (acc, k) => { acc[k] = $(`screen-${k}`); return acc; }, {}
  );

  function show(name) {
    Object.values(screens).forEach(s => s.classList.remove('active'));
    screens[name].classList.add('active');
  }

  // ─── Boot ─────────────────────────────────────────────────────────────────
  const MODEL_URL = 'https://github.com/favzqn/speakup/releases/download/v1.0/vosk-model-small-en-us-0.15.tar.gz';
  const MODEL_KEY = 'vosk_model_ready';

  async function init() {
    await registerSW();
    await loadLessons();
    bindEvents();
    updateOfflineBanner();
    renderStreak();
    buildBrandWave();
    buildMeter($('level-meter'));
    buildMeter($('ft-meter'));
    resetMeter($('level-meter'));
    resetMeter($('ft-meter'));
    window.addEventListener('online', updateOfflineBanner);
    window.addEventListener('offline', updateOfflineBanner);

    asr = new ASR({ modelUrl: MODEL_URL });

    asr.onProgress = ({ loaded, total, text }) => {
      const pct = total > 0 ? Math.round((loaded / total) * 100) : 0;
      $('dl-bar').style.transform = `scaleX(${pct / 100})`;
      $('dl-label').textContent = text || `${pct}% downloaded…`;
    };

    asr.onReady = () => {
      localStorage.setItem(MODEL_KEY, '1');
      $('offline-model-card').style.display = 'none';
      $('dl-progress-wrap').style.display = 'none';
      // Update home subtitle to show offline ready
      const sub = document.querySelector('.app-sub');
      if (sub) sub.textContent = 'Offline ready · Practice English anywhere';
    };

    asr.onError = (msg) => {
      $('dl-label').textContent = 'Download failed. Check connection and retry.';
      $('btn-dl-model').textContent = 'Retry';
      $('btn-dl-model').disabled = false;
    };

    // Show download prompt on first open if model not cached
    if (!localStorage.getItem(MODEL_KEY)) {
      $('offline-model-card').style.display = 'block';
    } else {
      // Model was downloaded before — start worker silently so it's ready
      asr.loadOfflineModel();
    }
  }

  // ─── Lessons ──────────────────────────────────────────────────────────────
  async function loadLessons() {
    try {
      const r = await fetch('lessons/beginner.json');
      const data = await r.json();
      lessons = data.lessons || [data];
    } catch {
      lessons = [{
        id: 'fallback', title: 'Basic Greetings', icon: 'book', level: 'Beginner',
        phrases: [
          { text: 'Hello, how are you?', translation: 'Halo, apa kabar?', phonetic: 'heh-LOH, how ar YOO', expectedDurationMs: 1800 },
          { text: 'My name is...', translation: 'Nama saya...', phonetic: 'my NAYM iz', expectedDurationMs: 1400 },
          { text: 'Nice to meet you.', translation: 'Senang bertemu dengan Anda.', phonetic: 'NAIS tuh MEET yoo', expectedDurationMs: 1800 },
          { text: 'Good morning!', translation: 'Selamat pagi!', phonetic: 'gud MOR-ning', expectedDurationMs: 1100 },
          { text: 'Thank you very much.', translation: 'Terima kasih banyak.', phonetic: 'THANK yoo VEH-ree much', expectedDurationMs: 1700 },
        ],
      }];
    }
    renderLessons();
  }

  function renderLessons() {
    const list = $('lesson-list');
    list.innerHTML = '';
    lessons.forEach((l, i) => {
      const prog = getProgress(l.id);
      const card = document.createElement('div');
      card.className = 'lesson-card';
      card.innerHTML = `
        <div class="icon-box">${icon(l.icon || 'book')}</div>
        <div class="lesson-info">
          <div class="lesson-name">${l.title}</div>
          <div class="lesson-meta">${l.phrases.length} phrases · ${l.level || 'Beginner'}</div>
          ${prog.done > 0 ? `<div class="lesson-prog">${prog.done}/${l.phrases.length} · avg ${prog.avg}</div>` : ''}
        </div>
        <div class="lesson-arrow"><svg class="ic"><use href="#i-chevron-right"/></svg></div>`;
      card.addEventListener('click', () => startLesson(i));
      list.appendChild(card);
    });
  }

  // ─── Streak ───────────────────────────────────────────────────────────────
  function getStreak() {
    try {
      const today = new Date().toDateString();
      const yesterday = new Date(Date.now() - 86400000).toDateString();
      const last = localStorage.getItem('streak_last');
      const days = parseInt(localStorage.getItem('streak_days') || '0');
      const todayCount = last === today ? parseInt(localStorage.getItem('streak_today') || '0') : 0;
      const activeDays = (last === today || last === yesterday) ? days : 0;
      return { days: activeDays, todayCount };
    } catch { return { days: 0, todayCount: 0 }; }
  }

  function recordStreakPractice() {
    try {
      const today = new Date().toDateString();
      const yesterday = new Date(Date.now() - 86400000).toDateString();
      const last = localStorage.getItem('streak_last');
      let days = parseInt(localStorage.getItem('streak_days') || '0');
      let todayCount = parseInt(localStorage.getItem('streak_today') || '0');

      if (last === today) {
        todayCount++;
      } else if (last === yesterday) {
        days++;
        todayCount = 1;
      } else {
        days = 1;
        todayCount = 1;
      }

      localStorage.setItem('streak_last', today);
      localStorage.setItem('streak_days', days);
      localStorage.setItem('streak_today', todayCount);
      return { days, todayCount };
    } catch { return { days: 0, todayCount: 0 }; }
  }

  function renderStreak() {
    const { days, todayCount } = getStreak();
    const badge = $('streak-badge');
    badge.style.display = 'block';

    const pct = Math.min(100, (todayCount / DAILY_GOAL) * 100);
    $('daily-bar').style.transform = `scaleX(${pct / 100})`;

    const flame = $('streak-flame'), target = $('streak-target');
    if (days > 0) {
      $('streak-text').textContent = `${days} day streak`;
      flame.classList.remove('hide'); target.classList.add('hide');
    } else {
      $('streak-text').textContent = 'Start your streak';
      flame.classList.add('hide'); target.classList.remove('hide');
    }

    $('streak-sub').textContent = todayCount >= DAILY_GOAL
      ? `Daily goal done · ${todayCount} phrases`
      : `${todayCount} / ${DAILY_GOAL} phrases today`;
  }

  // ─── Progress ─────────────────────────────────────────────────────────────
  function getProgress(id) {
    try {
      const d = JSON.parse(localStorage.getItem(`p_${id}`) || '{}');
      const vals = Object.values(d);
      return { done: vals.length, avg: vals.length ? Math.round(vals.reduce((a, b) => a + b) / vals.length) : 0 };
    } catch { return { done: 0, avg: 0 }; }
  }

  function saveScore(id, idx, score) {
    try {
      // Best score per phrase (for lesson progress)
      const d = JSON.parse(localStorage.getItem(`p_${id}`) || '{}');
      d[idx] = Math.max(score, d[idx] || 0);
      localStorage.setItem(`p_${id}`, JSON.stringify(d));

      // History (last 3 attempts)
      const hist = JSON.parse(localStorage.getItem(`h_${id}_${idx}`) || '[]');
      hist.push(score);
      if (hist.length > 3) hist.shift();
      localStorage.setItem(`h_${id}_${idx}`, JSON.stringify(hist));
    } catch {}
  }

  function getPhraseHistory(id, idx) {
    try { return JSON.parse(localStorage.getItem(`h_${id}_${idx}`) || '[]'); }
    catch { return []; }
  }

  // ─── Practice ─────────────────────────────────────────────────────────────
  async function startLesson(idx) {
    lessonIdx = idx;
    lesson = lessons[idx];
    phraseIdx = 0;
    sessionScores = [];
    state = S.IDLE;
    if (!recorder) recorder = new Recorder();
    show('practice');
    renderPhrase();
  }

  function renderPhrase() {
    const phrase = lesson.phrases[phraseIdx];
    phoneticVisible = false;

    $('practice-title').textContent = lesson.title;
    $('phrase-counter').textContent = `${phraseIdx + 1} / ${lesson.phrases.length}`;
    $('phrase-text').textContent = phrase.text;
    $('phrase-translation').textContent = phrase.translation || '';
    $('progress-bar').style.transform = `scaleX(${phraseIdx / lesson.phrases.length})`;

    // Phonetic hint
    const hasPhonetic = !!phrase.phonetic;
    $('btn-phonetic').style.display = hasPhonetic ? 'inline-flex' : 'none';
    $('phrase-phonetic').style.display = 'none';
    $('phrase-phonetic').textContent = phrase.phonetic || '';
    $('phonetic-label').textContent = 'Show pronunciation hint';

    // History dots
    const hist = getPhraseHistory(lesson.id, phraseIdx);
    const dotsEl = $('history-dots');
    if (hist.length > 0) {
      dotsEl.style.display = 'flex';
      dotsEl.innerHTML = '<span class="history-label">Last tries</span>'
        + hist.map(s => `<span class="hdot ${s >= 70 ? 'hdot-high' : s >= 45 ? 'hdot-mid' : 'hdot-low'}" title="${s}"></span>`).join('');
    } else {
      dotsEl.style.display = 'none';
    }

    $('feedback-card').classList.remove('visible');
    $('transcript-row').style.display = 'none';
    $('word-diff').style.display = 'none';
    $('live-transcript').style.display = 'none';
    setRecordIdle();
    resetMeter($('level-meter'));
    $('timer-display').textContent = '';
    $('status-msg').textContent = 'Listen to the phrase, then record yourself';
    $('btn-next-label').textContent = phraseIdx >= lesson.phrases.length - 1 ? 'Finish' : 'Next';
    $('btn-prev').style.visibility = phraseIdx === 0 ? 'hidden' : 'visible';

    state = S.IDLE;
  }

  // ─── Listen ───────────────────────────────────────────────────────────────
  function listenPhrase(rate = 1.0) {
    if (state === S.RECORDING) return;
    const phrase = lesson.phrases[phraseIdx];
    state = S.SPEAKING;
    const btn = $('listen-btn');
    $('listen-label').textContent = 'Playing…';
    btn.querySelector('use').setAttribute('href', '#i-pause');
    btn.classList.add('playing');
    $('status-msg').textContent = rate < 1 ? 'Slow version' : 'Listen carefully';

    speakAt(phrase.text, rate, () => {
      state = S.IDLE;
      $('listen-label').textContent = 'Listen';
      btn.querySelector('use').setAttribute('href', '#i-play');
      btn.classList.remove('playing');
      $('status-msg').textContent = 'Now try repeating it';
    });
  }

  // ─── Record ───────────────────────────────────────────────────────────────
  async function toggleRecord() {
    if (state === S.RECORDING) { stopRecord(); return; }
    if (state === S.SPEAKING) { window.speechSynthesis?.cancel(); }
    if (state === S.ANALYZING) return;

    try { await recorder.init(); } catch (e) {
      $('status-msg').textContent = e.message;
      return;
    }

    state = S.RECORDING;
    $('feedback-card').classList.remove('visible');
    setRecordingUI($('record-btn'), true);
    $('record-label').textContent = 'Recording… tap to stop';
    $('status-msg').textContent = 'Speak now';
    $('timer-display').classList.add('live');
    startMeter(recorder, $('level-meter'), () => state === S.RECORDING);

    recordStart = Date.now();
    timerInterval = setInterval(tickTimer, 100);

    $('live-transcript').style.display = 'block';
    $('live-transcript').textContent = '…listening…';

    // Start Web Speech BEFORE MediaRecorder — avoids mic capture conflict
    let wsError = null;
    webSpeechPromise = asr.startWebSpeech(text => {
      $('live-transcript').textContent = text || '…listening…';
    }).catch(e => { wsError = e.message; return null; });

    recorder.onStop = (buf) => handleAudioReady(buf, wsError);
    recorder.onError = () => {
      clearTimer();
      setRecordIdle();
      resetMeter($('level-meter'));
      state = S.IDLE;
      $('status-msg').textContent = 'Recording failed — try again';
    };
    recorder.start(10000);
  }

  function stopRecord() {
    clearTimer();
    $('timer-display').textContent = '';
    cancelMeter();
    asr.stopWebSpeech();
    recorder.stop();
  }

  async function handleAudioReady(audioBuffer, wsError) {
    state = S.ANALYZING;
    setRecordIdle();
    $('live-transcript').style.display = 'none';
    $('status-msg').textContent = 'Analyzing…';

    const phrase = lesson.phrases[phraseIdx];
    let transcript = null;
    let transcriptSource = null;

    // 1. Web Speech API result
    try { transcript = await webSpeechPromise; } catch { transcript = null; }
    if (transcript) transcriptSource = 'online';

    // 2. vosk offline fallback
    if (!transcript && asr.isOfflineReady) {
      $('status-msg').textContent = 'Transcribing offline…';
      try { transcript = await asr.transcribeOffline(audioBuffer); } catch { transcript = null; }
      if (transcript) transcriptSource = 'offline';
    }

    const result = Scorer.scoreRecording({
      transcript: transcript || null,
      expectedText: phrase.text,
      audioBuffer,
      expectedDurationMs: phrase.expectedDurationMs || 2000,
    });

    saveScore(lesson.id, phraseIdx, result.score);
    sessionScores.push(result.score);
    const streak = recordStreakPractice();
    renderStreak();

    // Build "You said" label with source and error info
    let transcriptDisplay = transcript && transcript.trim()
      ? transcript.trim()
      : null;
    let transcriptNote = transcriptDisplay
      ? (transcriptSource === 'offline' ? ' (offline)' : '')
      : wsError
        ? `(speech recognition error: ${wsError})`
        : asr.isOfflineReady
          ? '(no speech detected)'
          : '(offline model not loaded — tap Download on home screen)';

    showFeedback(result, transcriptDisplay, transcriptNote, streak);
    state = S.FEEDBACK;
  }

  function tickTimer() {
    const elapsed = (Date.now() - recordStart) / 1000;
    $('timer-display').textContent = elapsed.toFixed(1) + 's';
    if (elapsed >= 10) stopRecord();
  }

  function clearTimer() { clearInterval(timerInterval); timerInterval = null; }

  function setRecordIdle() {
    setRecordingUI($('record-btn'), false);
    $('record-label').textContent = 'Tap to record';
    $('timer-display').classList.remove('live');
  }

  // ─── Level meter (signature) ──────────────────────────────────────────────
  const METER_BARS = 48;
  let meterRaf = null;
  let meterHist = new Array(METER_BARS).fill(0.06);

  function icon(name) { return `<svg class="ic"><use href="#i-${name}"/></svg>`; }

  function setRecordingUI(btn, on) {
    btn.classList.toggle('recording', on);
    const svgs = btn.querySelectorAll('svg');
    svgs[0].classList.toggle('hide', on);
    svgs[1].classList.toggle('hide', !on);
  }

  function buildMeter(el) { el.innerHTML = '<i></i>'.repeat(METER_BARS); }

  function paintMeter(el) {
    const bars = el.children;
    for (let i = 0; i < bars.length; i++) bars[i].style.transform = `scaleY(${meterHist[i]})`;
  }

  function cancelMeter() { cancelAnimationFrame(meterRaf); meterRaf = null; }

  function resetMeter(el) {
    cancelMeter();
    meterHist.fill(0.06);
    el.classList.add('idle');
    paintMeter(el);
  }

  function startMeter(rec, el, isLive) {
    el.classList.remove('idle');
    meterHist.fill(0.06);
    paintMeter(el);
    cancelMeter();
    const step = () => {
      if (!isLive()) return;
      const lvl = Math.min(1, Math.max(0.06, rec.getLevel() * 5 + 0.06));
      meterHist.push(lvl); meterHist.shift();
      paintMeter(el);
      meterRaf = requestAnimationFrame(step);
    };
    meterRaf = requestAnimationFrame(step);
  }

  function buildBrandWave() {
    const wave = $('brand-wave');
    const n = 44;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const env = Math.sin(t * Math.PI);
      const v = 0.1 + 0.9 * env * (0.35 + 0.65 * Math.abs(Math.sin(t * Math.PI * 6)));
      const bar = document.createElement('i');
      bar.style.transform = `scaleY(${v.toFixed(3)})`;
      wave.appendChild(bar);
    }
  }

  // ─── Feedback ─────────────────────────────────────────────────────────────
  function showFeedback(result, transcript, transcriptNote, streak) {
    const circle = $('score-circle');
    circle.textContent = result.score;
    circle.className = 'score-circle ' + (result.score >= 70 ? 'high' : result.score >= 45 ? 'mid' : 'low');

    $('feedback-message').textContent = result.message;

    // Word diff
    const diffEl = $('word-diff');
    if (result.wordResults) {
      diffEl.innerHTML = result.wordResults
        .map(w => `<span class="word word-${w.status}">${w.word}</span>`).join(' ');
      diffEl.style.display = 'block';
    } else {
      diffEl.style.display = 'none';
    }

    // Transcript
    $('transcript-row').style.display = 'block';
    if (transcript) {
      $('transcript-text').textContent = transcript + (transcriptNote || '');
      $('transcript-text').style.color = 'var(--text)';
    } else {
      $('transcript-text').textContent = transcriptNote || '(not recognized)';
      $('transcript-text').style.color = 'var(--muted)';
    }

    // Streak milestone
    if (streak && streak.todayCount === DAILY_GOAL) {
      $('status-msg').textContent = `Daily goal reached · ${streak.days} day streak`;
    } else {
      $('status-msg').textContent = 'Record again or tap Next';
    }

    // Refresh history dots with updated scores
    const hist = getPhraseHistory(lesson.id, phraseIdx);
    const dotsEl = $('history-dots');
    dotsEl.style.display = 'flex';
    dotsEl.innerHTML = '<span class="history-label">Last tries</span>'
      + hist.map(s => `<span class="hdot ${s >= 70 ? 'hdot-high' : s >= 45 ? 'hdot-mid' : 'hdot-low'}" title="${s}"></span>`).join('');

    $('feedback-card').classList.add('visible');
  }

  // ─── Navigation ───────────────────────────────────────────────────────────
  function nextPhrase() {
    if (phraseIdx >= lesson.phrases.length - 1) { showComplete(); return; }
    phraseIdx++;
    renderPhrase();
  }

  function prevPhrase() {
    if (phraseIdx <= 0) return;
    phraseIdx--;
    renderPhrase();
  }

  function showComplete() {
    const avg = sessionScores.length
      ? Math.round(sessionScores.reduce((a, b) => a + b) / sessionScores.length) : 0;
    const fs = $('final-score');
    fs.textContent = avg;
    fs.className = 'final-score ' + (avg >= 70 ? 'high' : avg >= 45 ? 'mid' : 'low');
    $('final-phrases').textContent = `${sessionScores.length} phrase${sessionScores.length !== 1 ? 's' : ''}`;
    $('completion-msg').textContent = avg >= 80 ? 'Excellent' : avg >= 60 ? 'Good practice' : 'Keep going';
    $('progress-bar').style.transform = 'scaleX(1)';
    show('complete');
  }

  // ─── PWA install ──────────────────────────────────────────────────────────
  let installPrompt = null;
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    installPrompt = e;
    $('install-btn').style.display = 'flex';
  });

  function installApp() {
    installPrompt?.prompt();
    installPrompt?.userChoice.then(() => { installPrompt = null; $('install-btn').style.display = 'none'; });
  }

  // ─── Offline banner ───────────────────────────────────────────────────────
  function updateOfflineBanner() {
    $('offline-banner').classList.toggle('hidden', navigator.onLine);
  }

  // ─── Service Worker ───────────────────────────────────────────────────────
  async function registerSW() {
    if ('serviceWorker' in navigator) {
      try { await navigator.serviceWorker.register('sw.js'); } catch {}
    }
  }

  // ─── Events ───────────────────────────────────────────────────────────────
  function bindEvents() {
    $('btn-start').addEventListener('click', () => show('lessons'));
    $('btn-back-home').addEventListener('click', () => show('home'));
    $('btn-back-lessons').addEventListener('click', () => { show('lessons'); renderLessons(); });
    $('listen-btn').addEventListener('click', () => listenPhrase(1.0));
    $('slow-btn').addEventListener('click', () => listenPhrase(0.6));
    $('record-btn').addEventListener('click', toggleRecord);
    $('btn-phonetic').addEventListener('click', () => {
      phoneticVisible = !phoneticVisible;
      $('phrase-phonetic').style.display = phoneticVisible ? 'block' : 'none';
      $('phonetic-label').textContent = phoneticVisible ? 'Hide hint' : 'Show pronunciation hint';
    });
    $('btn-prev').addEventListener('click', prevPhrase);
    $('btn-next').addEventListener('click', nextPhrase);
    $('btn-retry').addEventListener('click', () => startLesson(lessonIdx));
    $('btn-home').addEventListener('click', () => { show('home'); renderStreak(); });
    $('install-btn').addEventListener('click', installApp);
    $('btn-dl-model').addEventListener('click', () => {
      $('btn-dl-model').disabled = true;
      $('btn-dl-model').textContent = 'Downloading…';
      $('dl-progress-wrap').style.display = 'block';
      $('btn-dl-skip').style.display = 'none';
      asr.loadOfflineModel();
    });
    $('btn-dl-skip').addEventListener('click', () => {
      $('offline-model-card').style.display = 'none';
    });
    $('btn-freetalk').addEventListener('click', () => show('freetalk'));
    $('btn-freetalk-back').addEventListener('click', () => { ftStop(); show('home'); });
    $('ft-record-btn').addEventListener('click', ftToggle);
    $('ft-clear').addEventListener('click', ftClear);
  }

  // ─── Free Talk ────────────────────────────────────────────────────────────
  let ftRecorder = null;
  let ftTimer = null;
  let ftRecording = false;
  let ftFullText = '';

  async function ftToggle() {
    if (ftRecording) { ftStop(); return; }
    if (!ftRecorder) ftRecorder = new Recorder();
    try { await ftRecorder.init(); } catch (e) { $('ft-transcript').textContent = e.message; return; }

    ftRecording = true;
    setRecordingUI($('ft-record-btn'), true);
    $('ft-record-label').textContent = 'Recording… tap to stop';
    $('ft-stats').style.display = 'none';
    $('ft-transcript').style.color = 'var(--muted)';
    $('ft-transcript').textContent = ftFullText || '…listening…';
    startMeter(ftRecorder, $('ft-meter'), () => ftRecording);

    const ftStart = Date.now();
    ftTimer = setInterval(() => { $('ft-timer').textContent = ((Date.now() - ftStart) / 1000).toFixed(1) + 's'; }, 100);

    const livePromise = asr.startWebSpeech(live => {
      $('ft-transcript').textContent = (ftFullText ? ftFullText + ' ' : '') + live;
    }).catch(() => null);

    ftRecorder.onStop = async (audioBuffer) => {
      clearInterval(ftTimer);
      ftRecording = false;
      cancelMeter();
      setRecordingUI($('ft-record-btn'), false);
      $('ft-record-label').textContent = 'Tap to record more';
      $('ft-timer').textContent = '';

      let transcript = await livePromise;
      if (!transcript && asr.isOfflineReady) transcript = await asr.transcribeOffline(audioBuffer).catch(() => null);

      if (transcript && transcript.trim()) ftFullText = (ftFullText ? ftFullText + ' ' : '') + transcript.trim();

      const words = ftFullText.trim().split(/\s+/).filter(Boolean).length;
      $('ft-transcript').style.color = 'var(--text)';
      $('ft-transcript').textContent = ftFullText || '(nothing recognized — check mic or internet)';
      if (ftFullText) { $('ft-stats').textContent = `${words} word${words !== 1 ? 's' : ''}`; $('ft-stats').style.display = 'block'; }
    };

    ftRecorder.onError = () => { clearInterval(ftTimer); ftRecording = false; setRecordingUI($('ft-record-btn'), false); resetMeter($('ft-meter')); };
    ftRecorder.start(60000);
  }

  function ftStop() {
    if (ftRecording) { asr.stopWebSpeech(); ftRecorder?.stop(); clearInterval(ftTimer); ftRecording = false; }
  }

  function ftClear() {
    ftStop();
    ftFullText = '';
    $('ft-transcript').style.color = 'var(--muted)';
    $('ft-transcript').textContent = 'Tap record and speak freely. Your words will appear here.';
    $('ft-stats').style.display = 'none';
    $('ft-timer').textContent = '';
    setRecordingUI($('ft-record-btn'), false);
    $('ft-record-label').textContent = 'Tap to record';
    resetMeter($('ft-meter'));
  }

  return { init };
})();

// speakAt — speak with custom rate
function speakAt(text, rate, onEnd) {
  if (!window.speechSynthesis) { onEnd?.(); return; }
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-US';
  u.rate = rate;
  u.pitch = 1.0;
  const voices = window.speechSynthesis.getVoices();
  const en = voices.find(v => v.lang === 'en-US' && !v.localService) || voices.find(v => v.lang.startsWith('en'));
  if (en) u.voice = en;
  u.onend = () => onEnd?.();
  u.onerror = () => onEnd?.();
  window.speechSynthesis.speak(u);
}

document.addEventListener('DOMContentLoaded', App.init);
