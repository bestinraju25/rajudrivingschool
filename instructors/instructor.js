/* Raju Driving School — /instructors/ app.
 * Instructor sees their classes per day, marks attendance and rates skills.
 * Login: choose name + 4-digit code (booking-v4-instructor-pin-login.sql).
 */
(function () {
  'use strict';
  const TZ = 'Asia/Kolkata';
  const SKILLS = { steering: 'Steering', clutch: 'Clutch', gears: 'Gears', braking: 'Braking', reversing: 'Reversing', parking: 'Parking', road: 'Road driving', signals: 'Signals & rules' };
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>'"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c]));
  const fmt = (iso, o) => new Intl.DateTimeFormat('en-IN', { timeZone: TZ, ...o }).format(new Date(iso));
  const time = (iso) => fmt(iso, { hour: 'numeric', minute: '2-digit' }).replace(':00', '');
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
  const addDays = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const dlabel = (d, o) => new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', ...o }).format(new Date(d + 'T00:00:00Z'));

  const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* private mode */ } } };
  const TOKEN = 'rds_ins_token', LAST = 'rds_ins_last';
  const S = { c: null, token: store.get(TOKEN), me: null, date: today(), from: addDays(today(), -3), week: [], rows: [], mark: null };

  let tt;
  function toast(text, kind = '') { const t = $('toast'); t.textContent = text; t.className = 'toast ' + kind; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => (t.hidden = true), kind === 'error' ? 6000 : 3500); }
  const friendly = (e) => { const m = String(e?.message || e || 'Something went wrong.'); return e?.code === 'PGRST202' || /Could not find the function/i.test(m) ? 'Instructor app is being set up. Please ask the office.' : m; };
  function view(id) { ['loginView', 'appView'].forEach((v) => ($(v).hidden = v !== id)); }
  // Any "log in again" answer means the session ended (new code set by office, or expired).
  function expired(error) { if (/log in again/i.test(error?.message || '')) { S.token = null; store.set(TOKEN, null); showLogin(); loginMsg('Please log in again.', 'error'); return true; } return false; }
  const rpc = (fn, args = {}) => S.c.rpc(fn, { p_token: S.token, ...args });

  // ---------- boot ----------
  async function init() {
    if (!window.supabase?.createClient) { toast('Could not load. Please refresh.', 'error'); return; }
    S.c = S.c || window.supabase.createClient(window.RAJU_SUPABASE_URL, window.RAJU_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
    if (!S.token) { showLogin(); return; }
    const { data, error } = await rpc('instructor_me');
    if (error && !expired(error)) { showLogin(); loginMsg(friendly(error), 'error'); return; }
    if (!data?.length) { S.token = null; store.set(TOKEN, null); showLogin(); return; }
    S.me = data[0];
    $('insName').textContent = S.me.name;
    $('logoutBtn').onclick = async () => {
      if (!confirm('Log out?')) return;
      await rpc('instructor_logout'); S.token = null; store.set(TOKEN, null); showLogin();
    };
    view('appView');
    await loadWeek(); await loadDay();
  }

  // ---------- login: name + 4-digit code ----------
  const loginMsg = (t, k = '') => { const m = $('loginMsg'); m.textContent = t; m.className = 'msg ' + k; m.hidden = !t; };
  async function showLogin() {
    view('loginView'); loginMsg('');
    const f = $('loginForm'), who = $('who'), code = $('code');
    code.value = '';
    const { data, error } = await S.c.rpc('instructor_login_list');
    if (error) { who.innerHTML = '<option value="">—</option>'; loginMsg(friendly(error), 'error'); return; }
    who.innerHTML = '<option value="">Choose your name</option>' + (data || []).map((i) => `<option value="${i.id}">${esc(i.name)}</option>`).join('');
    if ((data || []).some((i) => i.id === store.get(LAST))) { who.value = store.get(LAST); code.focus(); }
    if (!data?.length) loginMsg('No instructor logins yet. Please ask the office.', 'error');
    code.oninput = () => { code.value = code.value.replace(/\D/g, '').slice(0, 4); if (code.value.length === 4 && who.value) f.requestSubmit(); };
    f.onsubmit = async (e) => {
      e.preventDefault();
      if (!who.value) { loginMsg('Choose your name.', 'error'); return; }
      if (!/^\d{4}$/.test(code.value)) { loginMsg('Enter your 4-digit code.', 'error'); return; }
      $('loginBtn').disabled = true; loginMsg('');
      const { data: res, error: err } = await S.c.rpc('instructor_login', { p_instructor_id: who.value, p_pin: code.value });
      $('loginBtn').disabled = false;
      if (err || res?.error) { loginMsg(err ? friendly(err) : res.error, 'error'); code.value = ''; code.focus(); return; }
      S.token = res.token; store.set(TOKEN, res.token); store.set(LAST, who.value);
      init();
    };
  }

  // ---------- days ----------
  async function loadWeek() {
    const { data, error } = await rpc('instructor_week', { p_from: S.from, p_days: 14 });
    if (error) { if (!expired(error)) toast(friendly(error), 'error'); return; }
    S.week = data || []; renderDays();
  }
  function renderDays() {
    const t = today();
    $('days').innerHTML = S.week.map((w) => {
      const d = String(w.day).slice(0, 10);
      return `<button type="button" class="iday" data-d="${d}" aria-selected="${d === S.date}">${w.to_mark ? '<span class="dot"></span>' : ''}
        <small>${d === t ? 'Today' : dlabel(d, { weekday: 'short' })}</small><strong>${dlabel(d, { day: 'numeric' })}</strong><em>${w.classes ? w.classes + ' cls' : '–'}</em></button>`;
    }).join('');
    $('days').querySelectorAll('.iday').forEach((b) => (b.onclick = () => { S.date = b.dataset.d; renderDays(); loadDay(); }));
    $('days').querySelector('[aria-selected="true"]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }

  // ---------- classes ----------
  async function loadDay() {
    $('classes').innerHTML = '<div class="empty">Loading…</div>';
    const ask = S.date;
    const { data, error } = await rpc('instructor_day', { p_date: S.date });
    if (ask !== S.date) return;
    if (error) { if (expired(error)) return; $('classes').innerHTML = `<div class="empty">${esc(friendly(error))}</div>`; return; }
    S.rows = data || []; renderDay();
  }
  function state(r) {
    if (r.attendance) return r.attendance;
    return S.date > today() ? 'later' : 'tomark';
  }
  function renderDay() {
    const hours = S.rows.reduce((n, r) => n + r.duration_minutes / 60, 0);
    const toMark = S.rows.filter((r) => state(r) === 'tomark').length;
    $('summary').innerHTML = `<div><small>Classes</small><strong>${S.rows.length}</strong></div><div><small>Hours</small><strong>${hours}</strong></div><div><small>To mark</small><strong style="color:${toMark ? 'var(--red)' : 'inherit'}">${toMark}</strong></div>`;
    if (!S.rows.length) { $('classes').innerHTML = `<div class="empty">No classes ${S.date === today() ? 'today' : 'on ' + dlabel(S.date, { weekday: 'long', day: 'numeric', month: 'short' })}. 🚗</div>`; return; }
    $('classes').innerHTML = S.rows.map((r, i) => {
      const st = state(r);
      const tag = { present: '<span class="pill green">Present</span>', absent: '<span class="pill red">Absent</span>', tomark: '<span class="pill amber">Tap to mark</span>', later: `<span class="pill grey">${r.status === 'approved' ? 'Confirmed' : 'Waiting for office'}</span>` }[st];
      const course = r.package_name ? `${esc(r.package_name)} · ${r.hours_done}/${r.hours_total} h` : 'Pay per class';
      return `<button type="button" class="cls ${st}" data-i="${i}"><div class="t"><strong>${time(r.starts_at)}</strong><small>${r.duration_minutes / 60} hr</small></div>
        ${r.student_photo ? `<img class="sp" src="${esc(r.student_photo)}" alt="">` : `<span class="sp">${esc(String(r.student_name || '?').trim().charAt(0).toUpperCase())}</span>`}<div class="grow"><strong>${esc(r.student_name || 'Student')}</strong><span>Class ${r.class_number} · ${course}</span><span style="margin-top:5px">${tag}</span></div><span class="go">›</span></button>`;
    }).join('');
    $('classes').querySelectorAll('.cls').forEach((b) => (b.onclick = () => openSheet(S.rows[Number(b.dataset.i)])));
  }

  // ---------- mark sheet ----------
  const sheet = $('sheet'), form = $('markForm');
  sheet.querySelectorAll('[data-close]').forEach((x) => (x.onclick = () => (sheet.hidden = true)));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') sheet.hidden = true; });
  form.querySelectorAll('input[name=att]').forEach((r) => (r.onchange = () => ($('mSkills').hidden = form.att.value !== 'present')));

  function openSheet(r) {
    S.mark = { r, ratings: { ...(r.skill_ratings || {}) } };
    $('mName').textContent = r.student_name || 'Student';
    $('mInfo').textContent = `${time(r.starts_at)}–${time(r.ends_at)} · Class ${r.class_number}${r.package_name ? ' · ' + r.package_name : ''}`;
    $('mCall').href = r.student_phone ? 'tel:' + r.student_phone.replace(/\s+/g, '') : '#';
    $('mCall').hidden = !r.student_phone;
    form.att.value = r.attendance || 'present';
    form.note.value = r.instructor_note || '';
    $('mSkills').hidden = form.att.value !== 'present';
    renderRatings();
    const future = S.date > today();
    $('mSave').disabled = future;
    $('mSave').textContent = future ? 'You can mark this on the class day' : r.attendance ? 'Update' : 'Save';
    sheet.hidden = false;
  }
  function renderRatings() {
    const last = S.mark.r.last_ratings || {};
    $('mSkills').innerHTML = Object.entries(SKILLS).map(([k, label]) => `<div class="rate-row"><span>${label}${last[k] ? `<small>Last time: ${last[k]}/5</small>` : ''}</span>
      <span class="dots" data-k="${k}">${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-n="${n}" class="${(S.mark.ratings[k] || 0) >= n ? 'on' : ''} ${last[k] === n ? 'was' : ''}" aria-label="${label} ${n} of 5">${n}</button>`).join('')}</span></div>`).join('');
    $('mSkills').querySelectorAll('.dots button').forEach((b) => (b.onclick = () => {
      const k = b.parentElement.dataset.k, n = Number(b.dataset.n);
      S.mark.ratings[k] = S.mark.ratings[k] === n ? 0 : n; renderRatings();
    }));
  }
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('mSave'); btn.disabled = true; btn.textContent = 'Saving…';
    const ratings = Object.fromEntries(Object.entries(S.mark.ratings).filter(([, v]) => v > 0));
    const { error } = await rpc('instructor_mark_attendance', { p_booking_id: S.mark.r.booking_id, p_attendance: form.att.value, p_ratings: Object.keys(ratings).length ? ratings : null, p_note: form.note.value || null });
    btn.disabled = false; btn.textContent = 'Save';
    if (error) { if (expired(error)) { sheet.hidden = true; return; } toast(friendly(error), 'error'); return; }
    sheet.hidden = true; toast(form.att.value === 'present' ? '✅ Marked present' : 'Marked absent', 'success');
    await Promise.all([loadDay(), loadWeek()]);
  };

  init().catch((e) => { console.error(e); toast(friendly(e), 'error'); });
})();
