/* Raju Driving School — /booking/ student app.
 * Tabs: Book (instructor → day → free time → Book), My classes, Progress.
 * Needs booking-v2-upgrade.sql in Supabase.
 */
(function () {
  'use strict';
  const TZ = 'Asia/Kolkata';
  const SKILLS = { steering: 'Steering', clutch: 'Clutch', gears: 'Gears', braking: 'Braking', reversing: 'Reversing', parking: 'Parking', road: 'Road driving', signals: 'Signals & rules' };
  const LIVE = ['pending_payment', 'payment_recorded', 'approved'];
  const COLORS = ['#0757c9', '#e5483d', '#12895a', '#7a3fd1', '#d9771f', '#0e8a9a', '#c2410c'];
  const VEHICLE = { car: 'Car', two_wheeler: 'Two wheeler', heavy: 'Heavy vehicle' };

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
  const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } } };

  const S = { c: null, uid: null, settings: {}, courses: [], courseId: null, ins: [], insId: null, date: null, slots: [], dur: 60, start: null, bookings: [], busy: false };

  // ---------- toast ----------
  let tt;
  function toast(text, kind = '') {
    const t = $('toast'); t.textContent = text; t.className = 'toast ' + kind; t.hidden = false;
    clearTimeout(tt); tt = setTimeout(() => (t.hidden = true), kind === 'error' ? 6000 : 4000);
  }
  const friendly = (e) => {
    const m = String(e?.message || e || 'Something went wrong.');
    return e?.code === 'PGRST202' || /does not exist|Could not find the function/i.test(m) ? 'Online booking is being set up. Please call the school.' : m;
  };

  // ---------- tabs ----------
  function tab(name) {
    document.querySelectorAll('.app-tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
    document.querySelectorAll('.screen').forEach((s) => (s.hidden = s.dataset.screen !== name));
    window.scrollTo(0, 0);
    if (name === 'classes') renderClasses();
    if (name === 'progress') renderProgress();
  }

  // ---------- boot ----------
  async function init() {
    if (!window.supabase?.createClient) { toast('Could not load. Please refresh.', 'error'); return; }
    S.c = window.supabase.createClient(window.RAJU_SUPABASE_URL, window.RAJU_SUPABASE_ANON_KEY);
    const { data: { session } } = await S.c.auth.getSession();
    if (!session) { showLogin(); return; }
    $('loginView').hidden = true; $('appView').hidden = false;
    S.uid = session.user.id;

    document.querySelectorAll('.app-tabs button').forEach((b) => (b.onclick = () => tab(b.dataset.tab)));
    document.querySelectorAll('.seg button').forEach((b) => (b.onclick = () => setDur(Number(b.dataset.dur))));
    $('confirmBtn').onclick = book;
    $('logoutBtn').onclick = async () => { await S.c.auth.signOut(); location.reload(); };
    $('toggleHistory').onclick = () => { const h = $('history'); h.hidden = !h.hidden; $('toggleHistory').textContent = h.hidden ? 'Show' : 'Hide'; };

    const [p, s] = await Promise.all([
      S.c.from('student_profiles').select('full_name').eq('id', S.uid).maybeSingle(),
      S.c.from('school_settings').select('*').eq('id', 1).maybeSingle(),
    ]);
    $('studentName').textContent = p.data?.full_name || 'Student';
    S.settings = s.data || {};
    await Promise.all([loadCourses(), loadBookings()]);
    await loadInstructors();
  }

  // ---------- in-app login ----------
  function showLogin() {
    $('appView').hidden = true; $('loginView').hidden = false;
    const f = $('loginForm'), msg = (t, k) => { $('loginMsg').textContent = t; $('loginMsg').className = 'msg ' + k; $('loginMsg').hidden = !t; };
    f.onsubmit = async (e) => {
      e.preventDefault(); const btn = f.querySelector('button[type=submit]'); btn.disabled = true; msg('', '');
      const { error } = await S.c.auth.signInWithPassword({ email: f.email.value.trim(), password: f.password.value });
      btn.disabled = false;
      if (error) { msg(error.message === 'Invalid login credentials' ? 'Wrong email or password.' : error.message, 'error'); return; }
      init();
    };
    $('forgotBtn').onclick = async () => {
      const email = f.email.value.trim(); if (!email) { msg('Type your email first, then tap Forgot password.', 'error'); return; }
      const { error } = await S.c.auth.resetPasswordForEmail(email, { redirectTo: location.origin + '/student/reset-password.html' });
      msg(error ? error.message : 'Check your email for a reset link.', error ? 'error' : 'success');
    };
  }

  // ---------- course ----------
  async function loadCourses() {
    const { data } = await S.c.rpc('booking_enrollment_usage');
    S.courses = (data || []).filter((e) => e.status === 'active' && e.expires_on >= today());
    if (!S.courses.some((e) => e.id === S.courseId)) S.courseId = S.courses[0]?.id || null;
    renderCourse();
  }
  const course = () => S.courses.find((e) => e.id === S.courseId) || null;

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

  // ---------- instructors ----------
  async function loadInstructors() {
    const { data, error } = await S.c.rpc('booking_instructors', { p_vehicle_type: course()?.vehicle_type || null, p_days: 7 });
    if (error) { $('instructors').innerHTML = `<div class="empty" style="flex:1">${esc(friendly(error))}</div>`; return; }
    S.ins = data || [];
    if (!S.ins.some((i) => i.id === S.insId)) {
      const last = store.get('rds_last_instructor');
      S.insId = S.ins.some((i) => i.id === last) ? last : null;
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
    clearPick(); renderDays();
  }
  const instructor = () => S.ins.find((i) => i.id === S.insId);

  // ---------- days ----------
  function renderDays() {
    const ins = instructor(); if (!ins) return;
    const n = Math.min(Math.max(Number(S.settings.max_advance_days || 30), 1), 60);
    const work = ins.work_days || [0, 1, 2, 3, 4, 5, 6];
    const list = Array.from({ length: n }, (_, i) => addDays(today(), i));
    if (!list.includes(S.date) || !work.includes(dow(S.date))) S.date = list.find((d) => work.includes(dow(d))) || null;
    const mine = new Set(S.bookings.filter((b) => LIVE.includes(b.status)).map((b) => ymdOf(b.requested_start)));
    $('workHint').textContent = `· ${ins.name}: ${hoursText(ins)}`;
    $('days').innerHTML = list.map((d, i) => `<button type="button" class="day" data-d="${d}" aria-selected="${d === S.date}" ${work.includes(dow(d)) ? '' : 'disabled'}>
      <small>${i === 0 ? 'Today' : dlabel(d, { weekday: 'short' })}</small><strong>${dlabel(d, { day: 'numeric' })}</strong><i class="${mine.has(d) ? '' : 'none'}"></i></button>`).join('');
    $('days').querySelectorAll('.day:not(:disabled)').forEach((b) => (b.onclick = () => { S.date = b.dataset.d; $('days').querySelectorAll('.day').forEach((x) => x.setAttribute('aria-selected', String(x === b))); clearPick(); loadSlots(); }));
    $('pickWhen').hidden = false;
    $('days').querySelector('[aria-selected="true"]')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
    loadSlots();
  }
  function hoursText(i) {
    const t = (s) => { const h = Number(String(s).slice(0, 2)); return `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`; };
    return `${t(i.work_start)}–${t(i.work_end)}`;
  }

  // ---------- slots ----------
  async function loadSlots() {
    const root = $('slots'); $('pickTime').hidden = false;
    if (!S.date) { root.innerHTML = '<div class="empty">No working days coming up.</div>'; return; }
    root.innerHTML = '<div class="empty">Checking…</div>';
    const ask = S.insId + S.date;
    const { data, error } = await S.c.rpc('booking_day_slots', { p_instructor_id: S.insId, p_date: S.date });
    if (ask !== S.insId + S.date) return;
    if (error) { root.innerHTML = `<div class="empty">${esc(friendly(error))}</div>`; return; }
    S.slots = data || []; renderSlots();
  }
  const iso = (s) => new Date(s.slot_start).toISOString();
  const freeAt = (ms) => S.slots.some((s) => new Date(s.slot_start).getTime() === ms && s.status === 'available');
  function startable(s) { return s.status === 'available' && (S.dur === 60 || freeAt(new Date(s.slot_start).getTime() + 3600e3)); }

  function renderSlots() {
    const root = $('slots');
    const mine = S.slots.filter((s) => s.status === 'mine');
    const free = S.slots.filter(startable);
    const tail = S.start && S.dur === 120 ? new Date(new Date(S.start).getTime() + 3600e3).toISOString() : null;
    let html = mine.length ? `<div class="mine-note">You already have a class with ${esc(instructor()?.name)} at ${mine.map((s) => time(s.slot_start)).join(', ')}</div>` : '';
    html += free.length
      ? free.map((s) => `<button type="button" class="slot ${iso(s) === S.start ? 'on' : ''}" data-s="${iso(s)}">${time(s.slot_start)}</button>`).join('')
        + (tail ? '' : '')
      : `<div class="empty">${S.slots.length ? `No free ${S.dur === 120 ? '2-hour ' : ''}time this day. Try another day.` : 'Not working this day.'}</div>`;
    root.innerHTML = html;
    root.querySelectorAll('.slot').forEach((b) => (b.onclick = () => { S.start = S.start === b.dataset.s ? null : b.dataset.s; renderSlots(); renderConfirm(); }));
  }

  function setDur(m) {
    S.dur = m;
    document.querySelectorAll('.seg button').forEach((b) => b.classList.toggle('active', Number(b.dataset.dur) === m));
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

  // ---------- my classes ----------
  async function loadBookings() {
    const { data } = await S.c.from('bookings')
      .select('id,requested_start,requested_end,duration_minutes,status,attendance,skill_ratings,instructor_note,instructors:assigned_instructor_id(name)')
      .eq('student_id', S.uid).order('requested_start', { ascending: true });
    S.bookings = data || [];
    const up = upcoming().length; $('upBadge').hidden = !up; $('upBadge').textContent = up;
    if (!$('nextCard').closest('.screen').hidden) renderClasses();
  }
  const upcoming = () => S.bookings.filter((b) => LIVE.includes(b.status) && new Date(b.requested_end) > new Date());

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
    const up = upcoming(), cutoff = Number(S.settings.cancel_cutoff_hours || 0) * 3600e3, now = Date.now();
    const next = up[0];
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
    renderClasses();
    if (S.insId) { renderDays(); }
  }

  // ---------- progress ----------
  function renderProgress() {
    const e = course();
    const done = S.bookings.filter((b) => b.status === 'completed' && b.attendance !== 'absent').length;
    if (e) {
      const pct = Math.round(Number(e.hours_completed) / Number(e.total_hours) * 100);
      $('progressCourse').innerHTML = `<div class="card big-course"><div class="ring" style="--p:${pct}"><div><span><strong>${pct}%</strong><small>DONE</small></span></div></div>
        <div><h3>${esc(e.package_name)}</h3><p>${e.hours_completed} of ${e.total_hours} hours driven<br>${e.hours_left} hours left to book · valid till ${dlabel(e.expires_on, { day: 'numeric', month: 'short', year: 'numeric' })}</p></div></div>`;
    } else {
      $('progressCourse').innerHTML = `<div class="card big-course"><div class="ring" style="--p:${Math.min(100, done * 5)}"><div><span><strong>${done}</strong><small>CLASSES</small></span></div></div><div><h3>Classes attended</h3><p>Keep practising — your instructor rates your skills after each class.</p></div></div>`;
    }
    const latest = {};
    S.bookings.filter((b) => b.skill_ratings).forEach((b) => Object.entries(b.skill_ratings).forEach(([k, v]) => { if (v > 0) latest[k] = Number(v); }));
    $('skills').innerHTML = Object.entries(SKILLS).map(([k, label]) => `<div class="skill"><span>${label}</span><div class="bar"><i style="width:${(latest[k] || 0) * 20}%"></i></div><b>${latest[k] ? latest[k] + '/5' : '–'}</b></div>`).join('')
      + (Object.keys(latest).length ? '' : '<p class="muted" style="margin:4px 0 0;font-size:.82rem">Ratings appear after your instructor marks your first class.</p>');
    const noted = [...S.bookings].reverse().find((b) => b.instructor_note);
    $('lastNote').innerHTML = noted ? `<div class="note-card"><small>${esc((noted.instructors?.name || 'INSTRUCTOR').toUpperCase())} SAID · ${dayName(noted.requested_start).toUpperCase()}</small>“${esc(noted.instructor_note)}”</div>` : '';
  }

  init().catch((e) => { console.error(e); toast(friendly(e), 'error'); });
})();
