/* Raju Driving School — learner mock test (shared by the student app and /mock-test/).
 * 30 random questions from /assets/mock-test/{english|malayalam}.json, 20 seconds each,
 * 18/30 to pass. Attempts are saved to student_mock_test_attempts when a student is logged in.
 *
 *   RDSMock.renderStart(el, { client, uid })   → language picker + rules + history
 */
window.RDSMock = (function () {
  'use strict';
  const TOTAL = 30, PASS = 18, SECONDS = 20, LETTERS = ['A', 'B', 'C', 'D'];
  const LANG = { english: 'English', malayalam: 'മലയാളം' };
  const esc = (s) => String(s ?? '').replace(/[&<>'"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c]));
  const banks = {};
  let audio = null;

  function tone(f, d, delay = 0, g = 0.05) {
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === 'suspended') audio.resume();
      const o = audio.createOscillator(), v = audio.createGain(), t = audio.currentTime + delay;
      o.frequency.setValueAtTime(f, t); v.gain.setValueAtTime(0.0001, t); v.gain.exponentialRampToValueAtTime(g, t + 0.012); v.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(v); v.connect(audio.destination); o.start(t); o.stop(t + d + 0.02);
    } catch { /* sound is optional */ }
  }
  const sound = { right: () => { tone(660, 0.12); tone(880, 0.18, 0.1); }, pass: () => { tone(523, 0.18); tone(659, 0.18, 0.14); tone(784, 0.3, 0.28); }, fail: () => { tone(440, 0.18); tone(330, 0.3, 0.15); } };

  async function bank(lang) {
    if (!banks[lang]) {
      const r = await fetch(`/assets/mock-test/${lang}.json`);
      if (!r.ok) throw new Error('Questions could not be loaded. Please check your internet and try again.');
      banks[lang] = await r.json();
    }
    return banks[lang];
  }
  function pick(list) { const a = list.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a.slice(0, TOTAL); }

  // ---------------- start screen ----------------
  async function renderStart(el, ctx = {}) {
    let lang = (() => { try { return localStorage.getItem('rds_mock_lang') || 'english'; } catch { return 'english'; } })();
    el.innerHTML = `<div class="mt-start">
      <div class="mt-hero"><small>LEARNER'S LICENCE PRACTICE</small><h2>Mock test</h2><p>Just like the real test: 30 questions, 20 seconds each. Get 18 right to pass.</p>
        <div class="mt-rules"><span><b>30</b>questions</span><span><b>20s</b>each</span><span><b>18</b>to pass</span></div></div>
      <div class="label">Language</div>
      <div class="seg wide mt-lang">${Object.entries(LANG).map(([k, v]) => `<button type="button" data-lang="${k}" class="${k === lang ? 'active' : ''}">${v}</button>`).join('')}</div>
      <button type="button" class="btn yellow block mt-go">Start test</button>
      <div class="mt-history"></div></div>`;
    el.querySelectorAll('.mt-lang button').forEach((b) => (b.onclick = () => { lang = b.dataset.lang; try { localStorage.setItem('rds_mock_lang', lang); } catch { /* ignore */ } el.querySelectorAll('.mt-lang button').forEach((x) => x.classList.toggle('active', x === b)); }));
    el.querySelector('.mt-go').onclick = async (e) => {
      const btn = e.currentTarget; btn.disabled = true; btn.textContent = 'Loading questions…';
      try { const qs = pick(await bank(lang)); run(qs, lang, ctx, () => renderStart(el, ctx)); }
      catch (err) { alert(err.message); }
      btn.disabled = false; btn.textContent = 'Start test';
    };
    const hist = el.querySelector('.mt-history');
    if (!ctx.client || !ctx.uid) { hist.innerHTML = ctx.guestNote ? `<p class="muted mt-note">${ctx.guestNote}</p>` : ''; return; }
    const { data } = await ctx.client.from('student_mock_test_attempts').select('score,total_questions,passed,language,attempted_at').eq('student_id', ctx.uid).order('attempted_at', { ascending: false }).limit(10);
    if (!data?.length) { hist.innerHTML = '<p class="muted mt-note">Your scores will appear here.</p>'; return; }
    const best = Math.max(...data.map((x) => x.score));
    hist.innerHTML = `<div class="label">Your attempts <span class="muted" style="text-transform:none;letter-spacing:0">best ${best}/30</span></div><div class="list">${data.map((a) => `<div class="item mt-att"><span class="mt-sc ${a.passed ? 'ok' : 'no'}">${a.score}</span><div class="grow"><strong>${a.passed ? 'Passed' : 'Keep practising'}</strong><span>${new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(a.attempted_at))} · ${LANG[a.language] || a.language}</span></div></div>`).join('')}</div>`;
  }

  // ---------------- test ----------------
  function run(questions, lang, ctx, onExit) {
    const st = { i: 0, answers: Array(TOTAL).fill(null), done: Array(TOTAL).fill(false), timer: null };
    const ov = document.createElement('div');
    ov.className = 'mt' + (lang === 'malayalam' ? ' ml' : '');
    ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
    document.body.appendChild(ov); document.body.classList.add('mt-open');
    const score = () => questions.reduce((n, q, k) => n + (st.done[k] && st.answers[k] === q.answer ? 1 : 0), 0);
    const close = () => { clearInterval(st.timer); ov.remove(); document.body.classList.remove('mt-open'); onExit?.(); };

    function draw(timedOut = false) {
      clearInterval(st.timer);
      const q = questions[st.i], chosen = st.answers[st.i], last = st.i === TOTAL - 1;
      ov.innerHTML = `<header class="mt-top"><button type="button" class="mt-x" aria-label="Quit test">✕</button><div class="mt-pos"><b>${st.i + 1}</b>/${TOTAL}</div><span class="mt-score">Score ${score()}</span></header>
        <div class="mt-prog"><i style="width:${(st.i + 1) / TOTAL * 100}%"></i></div>
        <div class="mt-timer"><div class="mt-tbar"><i id="mtBar"></i></div><b id="mtSec">${SECONDS}</b></div>
        <main class="mt-body">${timedOut ? '<div class="mt-out">⏱ Time’s up — moving on</div>' : ''}
          <h2>${esc(q.question)}</h2>${q.image ? `<img class="mt-img" src="${esc(q.image)}" alt="">` : ''}
          <div class="mt-opts">${q.options.map((o, k) => `<button type="button" class="mt-opt ${chosen === k ? 'on' : ''}" data-k="${k}"><span>${LETTERS[k]}</span>${esc(o)}</button>`).join('')}</div></main>
        <footer class="mt-foot"><button type="button" class="btn ghost" id="mtPrev" ${st.i === 0 ? 'disabled' : ''}>‹</button><button type="button" class="btn block" id="mtNext">${last ? 'Finish' : chosen === null ? 'Skip' : 'Next'}</button></footer>`;
      ov.querySelector('.mt-x').onclick = () => { if (confirm('Quit this test? Your answers will be lost.')) close(); };
      ov.querySelectorAll('.mt-opt').forEach((b) => (b.onclick = () => {
        st.answers[st.i] = Number(b.dataset.k);
        ov.querySelectorAll('.mt-opt').forEach((x) => x.classList.toggle('on', x === b));
        ov.querySelector('#mtNext').textContent = last ? 'Finish' : 'Next';
      }));
      ov.querySelector('#mtPrev').onclick = () => { if (st.i > 0) { st.i--; draw(); } };
      ov.querySelector('#mtNext').onclick = next;
      ov.querySelector('.mt-body').scrollTop = 0;
      if (st.done[st.i]) { ov.querySelector('#mtSec').textContent = '–'; return; } // already answered → no timer
      const t0 = performance.now();
      const tick = () => {
        const left = Math.max(0, SECONDS * 1000 - (performance.now() - t0)), bar = ov.querySelector('#mtBar'), sec = ov.querySelector('#mtSec');
        if (!bar) return;
        bar.style.width = (left / (SECONDS * 10)) + '%'; bar.className = left <= 4000 ? 'danger' : left <= 8000 ? 'warn' : '';
        sec.textContent = Math.ceil(left / 1000);
        if (left <= 0) { clearInterval(st.timer); st.done[st.i] = true; if (st.answers[st.i] === null) { draw(true); setTimeout(() => (st.i < TOTAL - 1 ? (st.i++, draw()) : finish()), 700); } else next(); }
      };
      tick(); st.timer = setInterval(tick, 100);
    }
    function next() {
      clearInterval(st.timer);
      const q = questions[st.i];
      if (!st.done[st.i]) { st.done[st.i] = true; if (st.answers[st.i] === q.answer) sound.right(); }
      if (st.i < TOTAL - 1) { st.i++; draw(); } else finish();
    }
    async function finish() {
      clearInterval(st.timer);
      questions.forEach((_, k) => (st.done[k] = true));
      const s = score(), passed = s >= PASS, wrong = questions.map((q, k) => ({ q, k })).filter(({ q, k }) => st.answers[k] !== q.answer);
      passed ? sound.pass() : sound.fail();
      ov.innerHTML = `<header class="mt-top"><button type="button" class="mt-x" aria-label="Close">✕</button><div class="mt-pos">Result</div><span></span></header>
        <main class="mt-body mt-result">
          <div class="mt-ring ${passed ? 'ok' : 'no'}" style="--p:${s / TOTAL * 100}"><div><b>${s}</b><small>of ${TOTAL}</small></div></div>
          <h2>${passed ? '🎉 You passed!' : 'Keep practising'}</h2>
          <p class="muted">${passed ? 'Great work — you are ready for more practice tests.' : `You need ${PASS} to pass. ${PASS - s} more to go!`}</p>
          <div class="mt-stats"><span><b>${s}</b>right</span><span><b>${wrong.filter(({ k }) => st.answers[k] !== null).length}</b>wrong</span><span><b>${st.answers.filter((a) => a === null).length}</b>skipped</span></div>
          ${wrong.length ? `<div class="label" style="margin-top:6px">Check these</div><div class="mt-review">${wrong.map(({ q, k }) => `<div class="mt-rv"><strong>${k + 1}. ${esc(q.question)}</strong>${q.image ? `<img src="${esc(q.image)}" alt="">` : ''}<span class="ok">✓ ${esc(q.options[q.answer])}</span>${st.answers[k] !== null ? `<span class="no">✗ ${esc(q.options[st.answers[k]])}</span>` : '<span class="no">Skipped</span>'}</div>`).join('')}</div>` : ''}
          <p class="muted mt-saved" id="mtSaved"></p>
        </main>
        <footer class="mt-foot"><button type="button" class="btn ghost" id="mtClose">Close</button><button type="button" class="btn yellow block" id="mtAgain">Try another test</button></footer>`;
      ov.querySelector('.mt-x').onclick = close; ov.querySelector('#mtClose').onclick = close;
      ov.querySelector('#mtAgain').onclick = async () => { const qs = pick(await bank(lang)); questions.splice(0, TOTAL, ...qs); st.i = 0; st.answers.fill(null); st.done.fill(false); draw(); };
      if (ctx.client && ctx.uid) {
        const { error } = await ctx.client.from('student_mock_test_attempts').insert({ student_id: ctx.uid, language: lang, score: s, total_questions: TOTAL, pass_mark: PASS, passed, answers: questions.map((q, k) => ({ question_id: q.id, answer: st.answers[k], correct: q.answer })) });
        const n = ov.querySelector('#mtSaved'); if (n) n.textContent = error ? 'Could not save this score.' : '✓ Saved to your attempts';
      }
    }
    draw();
  }

  return { renderStart, TOTAL, PASS, SECONDS };
})();
