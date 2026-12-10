/* Raju Driving School — student app (/students/).
 * Views: login · 3-step register (with photo ≤ 15 KB) · app with tabs
 * Home · Book · Classes · Learn · Me.
 * Needs booking-v2 … v5 SQL in Supabase.
 */
(function () {
  'use strict';
  const TZ = 'Asia/Kolkata';
  const SKILLS = { steering: 'Steering', clutch: 'Clutch', gears: 'Gears', braking: 'Braking', reversing: 'Reversing', parking: 'Parking', road: 'Road driving', signals: 'Signals & rules' };
  const LIVE = ['pending_payment', 'payment_recorded', 'approved'];
  const COLORS = ['#0757c9', '#e5483d', '#12895a', '#7a3fd1', '#d9771f', '#0e8a9a', '#c2410c'];
  const VEHICLE = { car: 'Car', two_wheeler: 'Two wheeler', heavy: 'Heavy vehicle' };
  const APPLY = { 'LMV+M/cy': 'Car + Bike', 'LMV only': 'Car only', 'M/cy only': 'Bike only', Car: 'Car', 'Two Wheeler': 'Two wheeler', 'Car + Two Wheeler': 'Car + Two wheeler', 'Heavy Vehicle': 'Heavy vehicle', Other: 'Other' };
  const LESSONS = window.RDS_LESSONS || [], VIDEOS = window.RDS_VIDEOS || [];
  const PENDING_PHOTO = 'rds_pending_photo';

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>'"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c]));
  const fmt = (iso, o) => new Intl.DateTimeFormat('en-IN', { timeZone: TZ, ...o }).format(new Date(iso));
  const time = (iso) => fmt(iso, { hour: 'numeric', minute: '2-digit' }).replace(':00', '');
  const dayName = (iso) => fmt(iso, { weekday: 'short', day: 'numeric', month: 'short' });
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
  const ymdOf = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(iso));
  const addDays = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const dow = (d) => new Date(d + 'T00:00:00Z').getUTCDay();
  const dlabel = (d, o) => new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', ...o }).format(new Date(d + 'T00:00:00Z'));
  const initials = (s) => String(s || '?').trim().split(/\s+/).slice(0, 2).map((x) => x[0]).join('').toUpperCase();
  const money = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');
  const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* ignore */ } } };

  const S = { c: null, uid: null, email: '', profile: {}, settings: {}, courses: [], courseId: null, ins: [], insId: null, date: null, slots: [], dur: 60, start: null, bookings: [], payments: [], learn: [], learnTab: 'lessons', busy: false };

  // ---------- toast + helpers ----------
  let tt;
  function toast(text, kind = '') { const t = $('toast'); t.textContent = text; t.className = 'toast ' + kind; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => (t.hidden = true), kind === 'error' ? 6000 : 4000); }
  const friendly = (e) => { const m = String(e?.message || e || 'Something went wrong.'); return e?.code === 'PGRST202' || /Could not find the function/i.test(m) ? 'This part of the app is being set up. Please try again later.' : m; };
  const msgIn = (id) => (t, k = '') => { const m = $(id); m.textContent = t; m.className = 'msg ' + k; m.hidden = !t; if (t) m.scrollIntoView({ block: 'nearest' }); };
  function view(id) { ['loginView', 'registerView', 'appView'].forEach((v) => ($(v).hidden = v !== id)); window.scrollTo(0, 0); }
  function setPhoto(el, data, name) {
    el.style.backgroundImage = data ? `url("${data}")` : '';
    el.textContent = data ? '' : initials(name);
  }

  // ---------- sheet ----------
  const sheet = $('sheet');
  function openSheet(html) { $('sheetBox').innerHTML = html; sheet.hidden = false; $('sheetBox').scrollTop = 0; }
  function closeSheet() { sheet.hidden = true; $('sheetBox').innerHTML = ''; }
  sheet.querySelector('[data-close]').onclick = closeSheet;
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !sheet.hidden) closeSheet(); });

  // ================= BOOT =================
  async function init() {
    if (!window.supabase?.createClient) { toast('Could not load. Please refresh.', 'error'); return; }
    S.c = S.c || window.supabase.createClient(window.RAJU_SUPABASE_URL, window.RAJU_SUPABASE_ANON_KEY);
    const { data: { session } } = await S.c.auth.getSession();
    if (!session) { location.hash === '#register' ? showRegister() : showLogin(); return; }
    S.uid = session.user.id; S.email = session.user.email || '';

    const [p, s] = await Promise.all([
      S.c.from('student_profiles').select('*').eq('id', S.uid).maybeSingle(),
      S.c.from('school_settings').select('*').eq('id', 1).maybeSingle(),
    ]);
    S.profile = p.data || {}; S.settings = s.data || {};
    await savePendingPhoto();
    view('appView');
    renderHeader();
    bindApp();
    await Promise.all([loadCourses(), loadBookings(), loadPayments(), loadLearn()]);
    const want = (location.hash || '').slice(1);
    if (want === 'mock') { S.learnTab = 'mock'; tab('learn'); } else tab(['home', 'book', 'classes', 'learn', 'me'].includes(want) ? want : 'home');
    loadInstructors();
  }

  function renderHeader() {
    $('studentName').textContent = S.profile.full_name || 'Student';
    setPhoto($('topPhoto'), S.profile.photo_data, S.profile.full_name);
  }

  let bound = false;
  function bindApp() {
    if (bound) return; bound = true;
    document.querySelectorAll('.app-tabs button').forEach((b) => (b.onclick = () => tab(b.dataset.tab)));
    document.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => { if (b.dataset.go === 'mock') { S.learnTab = 'mock'; tab('learn'); } else tab(b.dataset.go); }));
    document.querySelectorAll('.seg button[data-dur]').forEach((b) => (b.onclick = () => setDur(Number(b.dataset.dur))));
    document.querySelectorAll('#learnSeg button').forEach((b) => (b.onclick = () => { S.learnTab = b.dataset.l; renderLearn(); }));
    $('confirmBtn').onclick = book;
    $('toggleHistory').onclick = () => { const h = $('history'); h.hidden = !h.hidden; renderClasses(); };
    $('logoutBtn').onclick = async () => { if (!confirm('Log out?')) return; await S.c.auth.signOut(); location.hash = ''; location.reload(); };
    $('editBtn').onclick = openEdit;
    $('codeBtn').onclick = openCode;
    $('mePhotoInput').onchange = changePhoto;
  }

  function tab(name) {
    document.querySelectorAll('.app-tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
    document.querySelectorAll('.screen').forEach((s) => (s.hidden = s.dataset.screen !== name));
    history.replaceState(null, '', '#' + name);
    window.scrollTo(0, 0);
    ({ home: renderHome, classes: renderClasses, learn: renderLearn, me: renderMe })[name]?.();
  }

  // ================= LOGIN =================
  function showLogin() {
    view('loginView');
    const f = $('loginForm'), msg = msgIn('loginMsg');
    let byEmail = store.get('rdsLoginMode') === 'email', chosen = null;
    const setMode = () => {
      $('mobileFields').hidden = byEmail; $('emailFields').hidden = !byEmail; $('forgotBtn').hidden = !byEmail;
      $('loginModeBtn').textContent = byEmail ? 'Log in with mobile number instead' : 'Log in with email instead';
      f.querySelector('.sub').textContent = byEmail ? 'Log in with your email' : 'Log in with your mobile number';
      msg('');
    };
    $('loginModeBtn').onclick = () => { byEmail = !byEmail; store.set('rdsLoginMode', byEmail ? 'email' : null); setMode(); };
    setMode();
    f.phone.oninput = () => { chosen = null; $('chooseStudent').hidden = true; };
    f.onsubmit = async (e) => {
      e.preventDefault(); const btn = f.querySelector('button[type=submit]'); btn.disabled = true; msg('');
      try {
        if (byEmail) {
          const { error } = await S.c.auth.signInWithPassword({ email: f.email.value.trim(), password: f.password.value });
          if (error) { msg(/invalid login/i.test(error.message) ? 'Wrong email or password.' : /confirm/i.test(error.message) ? 'Please confirm your email first — check your inbox.' : error.message, 'error'); return; }
          init(); return;
        }
        const phone = f.phone.value.replace(/\D/g, '').slice(-10), code = f.code.value.trim();
        if (phone.length !== 10) { msg('Enter your 10-digit mobile number.', 'error'); return; }
        if (!code) { msg('Enter the access code.', 'error'); return; }
        const { data, error } = await S.c.functions.invoke('student-access', { body: { action: 'login', phone, code, student_id: chosen } });
        if (error || !data) { msg('Could not log in. Please check your internet and try again.', 'error'); return; }
        if (data.error) { msg(data.error, 'error'); return; }
        if (data.choose) {
          const box = $('chooseStudent');
          box.innerHTML = '<p class="sub" style="margin:4px 0 8px">This number is used by more than one student. Who are you?</p>' +
            data.choose.map((s) => `<button type="button" class="btn ghost block" data-id="${esc(s.id)}" style="margin-bottom:8px">${esc(s.name)}</button>`).join('');
          box.hidden = false;
          box.querySelectorAll('[data-id]').forEach((b) => (b.onclick = () => { chosen = b.dataset.id; f.requestSubmit(); }));
          return;
        }
        const v = await S.c.auth.verifyOtp({ type: 'magiclink', token_hash: data.token_hash });
        if (v.error) { msg('Could not log in. Please try again.', 'error'); return; }
        init();
      } finally { btn.disabled = false; }
    };
    $('toRegister').onclick = () => { location.hash = 'register'; showRegister(); };
    $('forgotBtn').onclick = async () => {
      const email = f.email.value.trim(); if (!email) { msg('Type your email first, then tap Forgot password.', 'error'); return; }
      const { error } = await S.c.auth.resetPasswordForEmail(email, { redirectTo: location.origin + '/student/reset-password.html' });
      msg(error ? error.message : 'Check your email for a link to set a new password.', error ? 'error' : 'success');
    };
  }

  // ================= REGISTER =================
  const R = { step: 1, photo: null };
  function showRegister() {
    view('registerView'); goStep(1);
    const f = $('regForm'), msg = msgIn('regMsg');
    $('photoInput').onchange = async (e) => {
      const file = e.target.files[0]; if (!file) return;
      $('photoMeta').textContent = 'Preparing photo…';
      try {
        const out = await window.RDSPhoto.toSmallJpeg(file);
        R.photo = out.dataUrl;
        $('photoPreview').style.backgroundImage = `url("${out.dataUrl}")`; $('photoPreview').classList.add('has');
        $('photoMeta').innerHTML = `<b>✓ Photo ready</b><br>${Math.round(out.bytes / 1024 * 10) / 10} KB · tap to change`;
        msg('');
      } catch (err) { $('photoMeta').textContent = 'Tap to take or choose a photo'; msg(err.message, 'error'); }
      e.target.value = '';
    };
    $('regBack').onclick = () => { if (R.step > 1) goStep(R.step - 1); else { location.hash = ''; showLogin(); } };
    $('toLogin').onclick = () => { location.hash = ''; showLogin(); };
    f.onsubmit = async (e) => {
      e.preventDefault(); msg('');
      const err = check(R.step, f); if (err) { msg(err, 'error'); return; }
      if (R.step < 3) { goStep(R.step + 1); return; }
      const btn = $('regNext'); btn.disabled = true; btn.textContent = 'Creating account…';
      const email = f.email.value.trim();
      const meta = { full_name: f.full_name.value.trim(), phone: f.phone.value.trim(), date_of_birth: f.date_of_birth.value, blood_group: f.blood_group.value, address: f.address.value.trim(), pincode: f.pincode.value.trim(), applying_for: f.applying_for.value };
      const { data, error } = await S.c.auth.signUp({ email, password: f.password.value, options: { data: meta, emailRedirectTo: location.origin + '/students/' } });
      btn.disabled = false; btn.textContent = 'Create account';
      if (error) { msg(/registered|already/i.test(error.message) ? 'This email already has an account. Please log in.' : error.message, 'error'); return; }
      store.set(PENDING_PHOTO, JSON.stringify({ email: email.toLowerCase(), data: R.photo }));
      if (data.session) { location.hash = ''; init(); return; }
      location.hash = '';
      showLogin();
      msgIn('loginMsg')('Account created! 🎉 Check your email and tap the confirm link, then log in here.', 'success');
      $('loginForm').email.value = email;
    };
  }
  function goStep(n) {
    R.step = n;
    document.querySelectorAll('#regForm [data-step]').forEach((s) => (s.hidden = Number(s.dataset.step) !== n));
    document.querySelectorAll('.reg-steps i').forEach((i, k) => i.classList.toggle('on', k < n));
    $('regCount').textContent = `${n} of 3`;
    $('regNext').textContent = n === 3 ? 'Create account' : 'Next';
    $('toLogin').hidden = n !== 1;
    msgIn('regMsg')('');
    window.scrollTo(0, 0);
  }
  function check(step, f) {
    if (step === 1) {
      if (!R.photo) return 'Please add your photo.';
      if (f.full_name.value.trim().length < 2) return 'Please enter your full name.';
      if (f.phone.value.replace(/\D/g, '').length < 10) return 'Please enter a valid mobile number.';
    }
    if (step === 2) {
      if (!f.date_of_birth.value) return 'Please enter your date of birth.';
      if (!f.blood_group.value) return 'Please choose your blood group.';
      if (!f.applying_for.value) return 'Please choose what you are applying for.';
      if (f.address.value.trim().length < 5) return 'Please enter your full address.';
      if (!/^\d{6}$/.test(f.pincode.value.trim())) return 'Please enter a 6-digit pincode.';
    }
    if (step === 3) {
      if (!/^\S+@\S+\.\S+$/.test(f.email.value.trim())) return 'Please enter a valid email.';
      if (f.password.value.length < 8) return 'Password must be at least 8 characters.';
      if (f.password.value !== f.confirm.value) return 'Passwords do not match.';
      if (!f.terms.checked) return 'Please tick the agreement to continue.';
    }
    return '';
  }
  // Photo chosen during sign-up is saved on the first login (email confirmation means no session at sign-up).
  async function savePendingPhoto() {
    let p; try { p = JSON.parse(store.get(PENDING_PHOTO) || 'null'); } catch { p = null; }
    if (!p?.data || p.email !== S.email.toLowerCase()) return;
    if (!S.profile.photo_data) {
      const { error } = await S.c.from('student_profiles').update({ photo_data: p.data }).eq('id', S.uid);
      if (!error) S.profile.photo_data = p.data;
    }
    store.set(PENDING_PHOTO, null);
  }

  // ================= DATA =================
  async function loadCourses() {
    const { data } = await S.c.rpc('booking_enrollment_usage');
    S.courses = (data || []).filter((e) => e.status === 'active' && e.expires_on >= today());
    if (!S.courses.some((e) => e.id === S.courseId)) S.courseId = S.courses[0]?.id || null;
    renderCourse();
  }
  const course = () => S.courses.find((e) => e.id === S.courseId) || null;
  async function loadBookings() {
    const { data } = await S.c.from('bookings')
      .select('id,requested_start,requested_end,duration_minutes,status,attendance,skill_ratings,instructor_note,instructors:assigned_instructor_id(name)')
      .eq('student_id', S.uid).order('requested_start', { ascending: true });
    S.bookings = data || [];
    const up = upcoming().length; $('upBadge').hidden = !up; $('upBadge').textContent = up;
  }
  async function loadPayments() {
    const { data } = await S.c.from('fee_payments').select('amount,paid_on,payment_method,receipt_number').eq('student_id', S.uid).order('paid_on', { ascending: false });
    S.payments = data || [];
  }
  async function loadLearn() {
    const { data } = await S.c.from('student_learning_progress').select('content_type,content_key,completed_at').eq('student_id', S.uid);
    S.learn = data || [];
  }
  const upcoming = () => S.bookings.filter((b) => LIVE.includes(b.status) && new Date(b.requested_end) > new Date());
  const learnDone = (type, key) => S.learn.some((x) => x.content_type === type && x.content_key === key && x.completed_at);

  // ================= HOME =================
  function renderHome() {
    const next = upcoming()[0], e = course();
    $('homeNext').innerHTML = next
      ? `<button type="button" class="hero" data-go2="classes"><div><small>NEXT CLASS</small><h2>${fmt(next.requested_start, { weekday: 'long' })}, ${time(next.requested_start)}</h2><p>${dayName(next.requested_start)} · ${esc(next.instructors?.name || 'Instructor')} · ${next.duration_minutes / 60} hr</p></div></button>`
      : `<button type="button" class="hero" data-go2="book"><div><small>HI ${esc((S.profile.full_name || '').split(' ')[0].toUpperCase())} 👋</small><h2>Book your next class</h2><p>Pick an instructor and a free time →</p></div></button>`;
    $('homeNext').querySelector('[data-go2]').onclick = (ev) => tab(ev.currentTarget.dataset.go2);
    const attended = S.bookings.filter((b) => b.status === 'completed' && b.attendance !== 'absent').length;
    const learnPct = Math.round(S.learn.filter((x) => x.completed_at).length / (LESSONS.length + VIDEOS.length) * 100);
    $('homeStats').innerHTML = `<div><strong>${e ? e.hours_left : '–'}</strong><small>Hours left</small></div><div><strong>${attended}</strong><small>Classes done</small></div><div><strong>${learnPct}%</strong><small>Lessons</small></div>`;
    const latest = {};
    S.bookings.filter((b) => b.skill_ratings).forEach((b) => Object.entries(b.skill_ratings).forEach(([k, v]) => { if (v > 0) latest[k] = Number(v); }));
    $('skills').innerHTML = Object.entries(SKILLS).map(([k, l]) => `<div class="skill"><span>${l}</span><div class="bar"><i style="width:${(latest[k] || 0) * 20}%"></i></div><b>${latest[k] ? latest[k] + '/5' : '–'}</b></div>`).join('')
      + (Object.keys(latest).length ? '' : '<p class="muted" style="margin:2px 0 0;font-size:.8rem">Ratings appear after your instructor marks your first class.</p>');
    const noted = [...S.bookings].reverse().find((b) => b.instructor_note);
    $('lastNote').innerHTML = noted ? `<div class="note-card"><small>${esc((noted.instructors?.name || 'INSTRUCTOR').toUpperCase())} SAID · ${dayName(noted.requested_start).toUpperCase()}</small>“${esc(noted.instructor_note)}”</div>` : '';
  }

  // ================= BOOK =================
  function renderCourse() {
    const box = $('courseLine'), e = course();
    if (!e) {
      const fee = Number(S.settings.hourly_class_fee || 0);
      box.hidden = !fee;
      box.innerHTML = `<div class="grow"><strong>Pay per class</strong><small>${money(fee)} per hour · ask the office about packages</small></div>`;
      return;
    }
    const total = Number(e.total_hours), done = Number(e.hours_completed), booked = Number(e.hours_booked) - done;
    const name = S.courses.length > 1
      ? `<select id="coursePick" aria-label="Course">${S.courses.map((x) => `<option value="${x.id}" ${x.id === e.id ? 'selected' : ''}>${esc(x.package_name)}</option>`).join('')}</select>`
      : `<strong>${esc(e.package_name)}</strong>`;
    box.innerHTML = `<div class="grow">${name}<small>${VEHICLE[e.vehicle_type] || ''} · valid till ${dlabel(e.expires_on, { day: 'numeric', month: 'short' })}</small>
      <div class="bar"><i style="width:${done / total * 100}%"></i><i style="width:${booked / total * 100}%"></i></div></div>
      <div class="left">${e.hours_left}<br><small>HRS LEFT</small></div>`;
    box.hidden = false;
    const pick = $('coursePick');
    if (pick) pick.onchange = () => { S.courseId = pick.value; renderCourse(); clearPick(); loadInstructors(); };
  }
  async function loadInstructors() {
    const { data, error } = await S.c.rpc('booking_instructors', { p_vehicle_type: course()?.vehicle_type || null, p_days: 7 });
    if (error) { $('instructors').innerHTML = `<div class="empty" style="flex:1">${esc(friendly(error))}</div>`; return; }
    S.ins = data || [];
    if (!S.ins.some((i) => i.id === S.insId)) {
      // Pre-select: last instructor used, otherwise the one with the most free time this week.
      const last = store.get('rds_last_instructor');
      const best = S.ins.filter((i) => Number(i.free_slots) > 0).sort((a, b) => b.free_slots - a.free_slots)[0];
      S.insId = S.ins.some((i) => i.id === last) ? last : best?.id || null;
    }
    renderInstructors();
    if (S.insId) pickInstructor(S.insId);
  }
  function renderInstructors() {
    const root = $('instructors');
    if (!S.ins.length) { root.innerHTML = '<div class="empty" style="flex:1">No instructors available right now. Please call the school.</div>'; return; }
    root.innerHTML = S.ins.map((i, n) => {
      const free = Number(i.free_slots || 0);
      const av = i.photo_url ? `<img class="avatar" src="${esc(i.photo_url)}" alt="">` : `<span class="avatar" style="background:${COLORS[n % COLORS.length]}">${esc(initials(i.name))}</span>`;
      return `<button type="button" class="ins" data-id="${i.id}" aria-pressed="${i.id === S.insId}">${av}<span><strong>${esc(i.name)}${i.gender === 'female' ? ' ♀' : ''}</strong><small class="${free ? '' : 'none'}">${free ? `${free} free this week` : 'Full this week'}</small></span></button>`;
    }).join('');
    root.querySelectorAll('.ins').forEach((b) => (b.onclick = () => pickInstructor(b.dataset.id)));
  }
  function pickInstructor(id) {
    S.insId = id; store.set('rds_last_instructor', id);
    document.querySelectorAll('.ins').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.id === id)));
    const on = document.querySelector('.ins[aria-pressed="true"]'); if (on) on.parentElement.scrollLeft = on.offsetLeft - 14;
    clearPick(); renderDays();
  }
  const instructor = () => S.ins.find((i) => i.id === S.insId);
  function renderDays() {
    const ins = instructor(); if (!ins) return;
    const n = Math.min(Math.max(Number(S.settings.max_advance_days || 30), 1), 60);
    const work = ins.work_days || [0, 1, 2, 3, 4, 5, 6];
    const list = Array.from({ length: n }, (_, i) => addDays(today(), i));
    if (!list.includes(S.date) || !work.includes(dow(S.date))) { S.date = list.find((d) => work.includes(dow(d))) || null; S.autoDay = true; }
    const mine = new Set(S.bookings.filter((b) => LIVE.includes(b.status)).map((b) => ymdOf(b.requested_start)));
    const t = (s) => { const h = Number(String(s).slice(0, 2)); return `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`; };
    $('workHint').textContent = `· ${ins.name}: ${t(ins.work_start)}–${t(ins.work_end)}`;
    $('days').innerHTML = list.map((d, i) => `<button type="button" class="day" data-d="${d}" aria-selected="${d === S.date}" ${work.includes(dow(d)) ? '' : 'disabled'}>
      <small>${i === 0 ? 'Today' : dlabel(d, { weekday: 'short' })}</small><strong>${dlabel(d, { day: 'numeric' })}</strong><i class="${mine.has(d) ? '' : 'none'}"></i></button>`).join('');
    $('days').querySelectorAll('.day:not(:disabled)').forEach((b) => (b.onclick = () => { S.date = b.dataset.d; S.autoDay = false; $('days').querySelectorAll('.day').forEach((x) => x.setAttribute('aria-selected', String(x === b))); clearPick(); loadSlots(); }));
    $('pickWhen').hidden = false;
    $('days').querySelector('[aria-selected="true"]')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
    loadSlots();
  }
  async function loadSlots() {
    const root = $('slots'); $('pickTime').hidden = false;
    if (!S.date) { root.innerHTML = '<div class="empty">No working days coming up.</div>'; return; }
    root.innerHTML = '<div class="empty">Checking…</div>';
    const ask = S.insId + S.date;
    const { data, error } = await S.c.rpc('booking_day_slots', { p_instructor_id: S.insId, p_date: S.date });
    if (ask !== S.insId + S.date) return;
    if (error) { root.innerHTML = `<div class="empty">${esc(friendly(error))}</div>`; return; }
    S.slots = data || [];
    // If this day was picked automatically and has no free time left (e.g. late in the day), move to the next working day.
    if (S.autoDay && !S.slots.some(startable) && (S.autoTries = (S.autoTries || 0) + 1) <= 14) {
      const work = instructor()?.work_days || [0, 1, 2, 3, 4, 5, 6];
      let d = addDays(S.date, 1); while (!work.includes(dow(d))) d = addDays(d, 1);
      const btn = $('days').querySelector(`[data-d="${d}"]`);
      if (btn) { S.date = d; $('days').querySelectorAll('.day').forEach((x) => x.setAttribute('aria-selected', String(x === btn))); btn.scrollIntoView({ inline: 'nearest', block: 'nearest' }); return loadSlots(); }
    }
    S.autoTries = 0;
    renderSlots();
  }
  const iso = (s) => new Date(s.slot_start).toISOString();
  const freeAt = (ms) => S.slots.some((s) => new Date(s.slot_start).getTime() === ms && s.status === 'available');
  const startable = (s) => s.status === 'available' && (S.dur === 60 || freeAt(new Date(s.slot_start).getTime() + 3600e3));
  function renderSlots() {
    const mine = S.slots.filter((s) => s.status === 'mine'), free = S.slots.filter(startable);
    let html = mine.length ? `<div class="mine-note">You already have a class with ${esc(instructor()?.name)} at ${mine.map((s) => time(s.slot_start)).join(', ')}</div>` : '';
    html += free.length ? free.map((s) => `<button type="button" class="slot ${iso(s) === S.start ? 'on' : ''}" data-s="${iso(s)}">${time(s.slot_start)}</button>`).join('')
      : `<div class="empty">${S.slots.length ? `No free ${S.dur === 120 ? '2-hour ' : ''}time this day. Try another day.` : 'Not working this day.'}</div>`;
    $('slots').innerHTML = html;
    $('slots').querySelectorAll('.slot').forEach((b) => (b.onclick = () => { S.start = S.start === b.dataset.s ? null : b.dataset.s; renderSlots(); renderConfirm(); }));
  }
  function setDur(m) {
    S.dur = m;
    document.querySelectorAll('.seg button[data-dur]').forEach((b) => b.classList.toggle('active', Number(b.dataset.dur) === m));
    if (S.start && !S.slots.some((s) => iso(s) === S.start && startable(s))) S.start = null;
    renderSlots(); renderConfirm();
  }
  function clearPick() { S.start = null; renderConfirm(); }
  function renderConfirm() {
    const box = $('confirm');
    if (!S.start) { box.hidden = true; return; }
    const end = new Date(new Date(S.start).getTime() + S.dur * 60e3).toISOString(), e = course();
    $('confirmWhen').textContent = `${dayName(S.start)} · ${time(S.start)}–${time(end)}`;
    $('confirmWho').textContent = `${instructor()?.name} · ${S.dur / 60} hr` + (e ? ` · from your ${e.hours_left} hrs` : Number(S.settings.hourly_class_fee) ? ` · ${money(S.settings.hourly_class_fee * S.dur / 60)}` : '');
    box.hidden = false;
  }
  async function book() {
    if (!S.start || S.busy) return;
    S.busy = true; const btn = $('confirmBtn'); btn.disabled = true; btn.textContent = '…';
    const when = `${dayName(S.start)}, ${time(S.start)}`;
    const { error } = await S.c.rpc('booking_create', { p_instructor_id: S.insId, p_start: S.start, p_duration_minutes: S.dur, p_enrollment_id: S.courseId });
    S.busy = false; btn.disabled = false; btn.textContent = 'Book';
    S.start = null; renderConfirm();
    if (error) { toast(friendly(error), 'error'); loadSlots(); return; }
    toast(S.settings.student_auto_approve ? `✅ Booked for ${when}` : `✅ Request sent for ${when}. The office will confirm.`, 'success');
    await Promise.all([loadSlots(), loadBookings(), loadCourses()]);
    renderDays();
  }

  // ================= CLASSES =================
  function status(b) {
    if (b.status === 'completed') return b.attendance === 'absent' ? ['red', 'Missed'] : ['green', b.attendance === 'present' ? 'Attended' : 'Done'];
    return { approved: ['green', 'Confirmed'], cancelled: ['grey', 'Cancelled'], rejected: ['red', 'Declined'] }[b.status] || ['amber', 'Waiting'];
  }
  function item(b, cancellable) {
    const [cls, label] = status(b);
    const r = b.skill_ratings && Object.values(b.skill_ratings).filter((v) => v > 0);
    const avg = r?.length ? Math.round(r.reduce((a, v) => a + Number(v), 0) / r.length) : 0;
    return `<div class="item"><div class="date"><small>${fmt(b.requested_start, { month: 'short' })}</small><strong>${fmt(b.requested_start, { day: 'numeric' })}</strong><small>${fmt(b.requested_start, { weekday: 'short' })}</small></div>
      <div class="grow"><strong>${time(b.requested_start)} – ${time(b.requested_end)}</strong><span>${esc(b.instructors?.name || 'Instructor')} · <span class="pill ${cls}" style="display:inline">${label}</span></span>${avg ? `<div class="stars">${'★'.repeat(avg)}${'☆'.repeat(5 - avg)}</div>` : ''}</div>
      ${cancellable ? `<button type="button" class="x-btn" data-id="${b.id}">Cancel</button>` : ''}</div>`;
  }
  function renderClasses() {
    const up = upcoming(), cutoff = Number(S.settings.cancel_cutoff_hours || 0) * 3600e3, now = Date.now(), next = up[0];
    $('nextCard').innerHTML = next
      ? `<div class="next"><small>NEXT CLASS</small><h2>${fmt(next.requested_start, { weekday: 'long' })}, ${time(next.requested_start)}</h2><p>${dayName(next.requested_start)} · with ${esc(next.instructors?.name || 'your instructor')} · ${next.duration_minutes / 60} hr</p></div>`
      : '<div class="next"><small>NO CLASS BOOKED</small><h2>Ready to drive?</h2><p>Tap Book below to pick a time.</p></div>';
    $('upcoming').innerHTML = up.length ? up.map((b) => item(b, new Date(b.requested_start).getTime() - now >= cutoff)).join('') : '<div class="empty">No upcoming classes.</div>';
    const past = S.bookings.filter((b) => !up.includes(b)).reverse();
    $('history').innerHTML = past.length ? past.slice(0, 30).map((b) => item(b, false)).join('') : '<div class="empty">No past classes yet.</div>';
    $('toggleHistory').textContent = $('history').hidden ? `Show (${past.length})` : 'Hide';
    $('upcoming').querySelectorAll('.x-btn').forEach((b) => (b.onclick = () => cancel(b)));
  }
  async function cancel(btn) {
    const b = S.bookings.find((x) => x.id === btn.dataset.id);
    if (!confirm(`Cancel your class on ${dayName(b.requested_start)} at ${time(b.requested_start)}?`)) return;
    btn.disabled = true;
    const { error } = await S.c.rpc('booking_cancel', { p_booking_id: b.id });
    if (error) { toast(friendly(error), 'error'); btn.disabled = false; return; }
    toast('Class cancelled.', 'success');
    await Promise.all([loadBookings(), loadCourses()]);
    renderClasses(); if (S.insId) renderDays();
  }

  // ================= LEARN =================
  function renderLearn() {
    const total = LESSONS.length + VIDEOS.length, done = S.learn.filter((x) => x.completed_at).length, pct = total ? Math.round(done / total * 100) : 0;
    $('learnHead').innerHTML = `<div class="ring" style="--p:${pct}"><div><span><strong>${pct}%</strong><small>DONE</small></span></div></div><div><h3>Learning hub</h3><p>${done} of ${total} completed · ${LESSONS.length} lessons and ${VIDEOS.length} videos. Read, practise with your instructor, then mark complete.</p></div>`;
    document.querySelectorAll('#learnSeg button').forEach((b) => b.classList.toggle('active', b.dataset.l === S.learnTab));
    const list = $('learnList');
    $('learnHead').hidden = S.learnTab === 'mock';
    if (S.learnTab === 'mock') { window.RDSMock.renderStart(list, { client: S.c, uid: S.uid }); return; }
    if (S.learnTab === 'lessons') {
      list.innerHTML = LESSONS.map((l, i) => `<button type="button" class="lesson ${learnDone('lesson', l[0]) ? 'done' : ''}" data-i="${i}"><span class="n">${learnDone('lesson', l[0]) ? '✓' : i + 1}</span><span class="grow"><strong>${esc(l[1])}</strong><span>${esc(l[2])}</span></span><span class="go">›</span></button>`).join('');
      list.querySelectorAll('.lesson').forEach((b) => (b.onclick = () => openLesson(Number(b.dataset.i))));
    } else {
      list.innerHTML = VIDEOS.map((v, i) => `<button type="button" class="lesson ${learnDone('video', v[0]) ? 'done' : ''}" data-i="${i}"><img src="https://i.ytimg.com/vi/${esc(v[3])}/mqdefault.jpg" alt="" loading="lazy"><span class="grow"><strong>${esc(v[1])}</strong><span>${esc(v[2])}${learnDone('video', v[0]) ? ' · ✓ Watched' : ''}</span></span><span class="go">▶</span></button>`).join('');
      list.querySelectorAll('.lesson').forEach((b) => (b.onclick = () => openVideo(Number(b.dataset.i))));
    }
  }
  function openLesson(i) {
    const l = LESSONS[i], d = learnDone('lesson', l[0]);
    openSheet(`<div class="read"><div class="kick">LESSON ${String(i + 1).padStart(2, '0')} OF ${LESSONS.length}</div><h2>${esc(l[1])}</h2><p class="intro">${esc(l[2])}</p>${l[3].split('\n\n').map((p) => `<p>${esc(p)}</p>`).join('')}</div>
      <div class="sheet-actions">${i > 0 ? '<button type="button" class="btn ghost" id="lPrev">‹ Back</button>' : ''}<button type="button" class="btn ${d ? 'ghost' : ''}" id="lDone">${d ? '✓ Completed' : 'Mark complete'}</button>${i < LESSONS.length - 1 ? '<button type="button" class="btn ghost" id="lNext">Next ›</button>' : ''}</div>`);
    $('lDone').onclick = async () => { await toggleLearn('lesson', l[0], l[1]); openLesson(i); };
    if ($('lPrev')) $('lPrev').onclick = () => openLesson(i - 1);
    if ($('lNext')) $('lNext').onclick = () => openLesson(i + 1);
  }
  function openVideo(i) {
    const v = VIDEOS[i], d = learnDone('video', v[0]);
    openSheet(`<div class="read"><div class="kick">${esc(v[2]).toUpperCase()}</div><h2>${esc(v[1])}</h2><div class="video-frame"><iframe src="https://www.youtube-nocookie.com/embed/${esc(v[3])}?rel=0" title="${esc(v[1])}" allow="accelerometer; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></div></div>
      <div class="sheet-actions"><button type="button" class="btn ${d ? 'ghost' : ''}" id="vDone">${d ? '✓ Watched' : 'Mark as watched'}</button></div>`);
    $('vDone').onclick = async () => { await toggleLearn('video', v[0], v[1]); openVideo(i); };
  }
  async function toggleLearn(type, key, title) {
    const complete = !learnDone(type, key);
    const { error } = await S.c.from('student_learning_progress').upsert({ student_id: S.uid, content_type: type, content_key: key, title, completed_at: complete ? new Date().toISOString() : null, updated_at: new Date().toISOString() }, { onConflict: 'student_id,content_type,content_key' });
    if (error) { toast(friendly(error), 'error'); return; }
    await loadLearn(); renderLearn();
    if (complete) toast('✓ Marked complete', 'success');
  }

  // ================= ME =================
  function renderMe() {
    const p = S.profile;
    setPhoto($('mePhoto'), p.photo_data, p.full_name);
    $('meName').textContent = p.full_name || 'Student';
    $('meSub').textContent = [APPLY[p.applying_for] || p.applying_for, p.phone].filter(Boolean).join(' · ') || S.email;
    const feeTotal = Number(p.total_course_fee || 0), paid = S.payments.reduce((n, x) => n + Number(x.amount || 0), 0), bal = Math.max(0, feeTotal - paid);
    $('fees').innerHTML = `<div><small>COURSE FEE</small><strong>${money(feeTotal)}</strong></div><div><small>PAID</small><strong class="ok">${money(paid)}</strong></div><div><small>BALANCE</small><strong class="${bal ? 'bal' : 'ok'}">${money(bal)}</strong></div>`
      + (S.payments.length ? `<details><summary>Payments (${S.payments.length})</summary>${S.payments.map((x) => `<div class="pay"><span>${dlabel(String(x.paid_on).slice(0, 10), { day: 'numeric', month: 'short', year: 'numeric' })} · ${esc(x.payment_method || '')}${x.receipt_number ? ' #' + esc(x.receipt_number) : ''}</span><b>${money(x.amount)}</b></div>`).join('')}</details>` : '');
    const row = (k, v) => `<div><span>${k}</span><b>${esc(v || '—')}</b></div>`;
    $('meRows').innerHTML = (/@students\.rajudrivingschool\.com$/i.test(S.email) ? '' : row('Email', S.email)) + row('Mobile', p.phone) + row('Date of birth', p.date_of_birth ? dlabel(p.date_of_birth, { day: 'numeric', month: 'short', year: 'numeric' }) : '') + row('Blood group', p.blood_group) + row('Applying for', APPLY[p.applying_for] || p.applying_for) + row('Address', [p.address, p.pincode].filter(Boolean).join(' – '));
  }
  async function changePhoto(e) {
    const file = e.target.files[0]; e.target.value = ''; if (!file) return;
    try {
      toast('Saving photo…');
      const out = await window.RDSPhoto.toSmallJpeg(file);
      const { error } = await S.c.from('student_profiles').update({ photo_data: out.dataUrl }).eq('id', S.uid);
      if (error) throw error;
      S.profile.photo_data = out.dataUrl; renderHeader(); renderMe();
      toast(`✓ Photo updated (${Math.round(out.bytes / 102.4) / 10} KB)`, 'success');
    } catch (err) { toast(friendly(err), 'error'); }
  }
  async function openCode() {
    const own = (await S.c.rpc('student_has_own_code')).data === true;
    openSheet(`<div class="sheet-head"><div><h2>My login code</h2><p>${own ? 'You have your own code. Only your code works for your mobile number.' : 'You log in with the school\'s code. You can set your own code if you want — then only you can open your account.'}</p></div></div>
      <form class="edit-form" id="codeForm">
        <label class="field">New code (4 to 6 digits)<input name="code" type="password" inputmode="numeric" maxlength="6" autocomplete="new-password"></label>
        <label class="field">Type it again<input name="again" type="password" inputmode="numeric" maxlength="6" autocomplete="new-password"></label>
        <div id="codeMsg" class="msg" hidden></div>
        <button class="btn block" type="submit">Save my code</button>
        ${own ? '<button class="btn ghost block" type="button" id="codeReset" style="margin-top:10px">Go back to the school code</button>' : ''}
      </form>`);
    const f = $('codeForm'), msg = msgIn('codeMsg');
    f.onsubmit = async (e) => {
      e.preventDefault();
      const code = f.code.value.trim();
      if (!/^\d{4,6}$/.test(code)) { msg('Use 4 to 6 digits.', 'error'); return; }
      if (code !== f.again.value.trim()) { msg('The two codes are not the same.', 'error'); return; }
      const { error } = await S.c.rpc('student_set_own_code', { p_code: code });
      if (error) { msg(friendly(error), 'error'); return; }
      closeSheet(); toast('✓ Your code is saved. Use it next time you log in.', 'success');
    };
    if (own) $('codeReset').onclick = async () => {
      if (!confirm('Use the school code again instead of your own?')) return;
      const { error } = await S.c.rpc('student_set_own_code', { p_code: '' });
      if (error) { msg(friendly(error), 'error'); return; }
      closeSheet(); toast('Done. Log in with the school code from now on.', 'success');
    };
  }
  function openEdit() {
    const p = S.profile, opt = (v, cur) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(APPLY[v] || v)}</option>`;
    openSheet(`<div class="sheet-head"><div><h2>Edit my details</h2><p>Keep these the same as your ID documents.</p></div></div>
      <form class="edit-form" id="editForm">
        <label class="field">Full name<input name="full_name" value="${esc(p.full_name || '')}" maxlength="120" required></label>
        <label class="field">Mobile number<input name="phone" type="tel" value="${esc(p.phone || '')}"></label>
        <div class="two"><label class="field">Date of birth<input name="date_of_birth" type="date" value="${esc(p.date_of_birth || '')}"></label>
        <label class="field">Blood group<select name="blood_group"><option value="">—</option>${['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((g) => `<option ${g === p.blood_group ? 'selected' : ''}>${g}</option>`).join('')}</select></label></div>
        <label class="field">Applying for<select name="applying_for"><option value="">—</option>${Object.keys(APPLY).map((v) => opt(v, p.applying_for)).join('')}</select></label>
        <label class="field">Address<textarea name="address" rows="2" maxlength="500">${esc(p.address || '')}</textarea></label>
        <label class="field">Pincode<input name="pincode" inputmode="numeric" maxlength="6" value="${esc(p.pincode || '')}"></label>
        <div class="sheet-actions"><button type="button" class="btn ghost" data-cancel>Cancel</button><button class="btn" type="submit">Save</button></div>
      </form>`);
    const f = $('editForm');
    f.querySelector('[data-cancel]').onclick = closeSheet;
    f.onsubmit = async (ev) => {
      ev.preventDefault();
      const u = { full_name: f.full_name.value.trim(), phone: f.phone.value.trim() || null, date_of_birth: f.date_of_birth.value || null, blood_group: f.blood_group.value || null, applying_for: f.applying_for.value || null, address: f.address.value.trim() || null, pincode: f.pincode.value.trim() || null };
      if (!u.full_name) { toast('Please enter your name.', 'error'); return; }
      const { error } = await S.c.from('student_profiles').update(u).eq('id', S.uid);
      if (error) { toast(friendly(error), 'error'); return; }
      Object.assign(S.profile, u); closeSheet(); renderHeader(); renderMe(); toast('✓ Details saved', 'success');
    };
  }

  init().catch((e) => { console.error(e); toast(friendly(e), 'error'); });
})();
