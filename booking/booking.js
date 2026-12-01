/* Raju Driving School — /booking/ student class booking.
 * Needs booking-v2-upgrade.sql installed in Supabase.
 * Flow: choose instructor → choose day → choose free slot → confirm.
 */
(function () {
  'use strict';
  const TZ = 'Asia/Kolkata';
  const SKILLS = { steering: 'Steering', clutch: 'Clutch', gears: 'Gears', braking: 'Braking', reversing: 'Reversing', parking: 'Parking', road: 'Road driving', signals: 'Signals & rules' };
  const ACTIVE = ['pending_payment', 'payment_recorded', 'approved'];
  const AVATAR_COLORS = ['#0757c9', '#ef3e32', '#14915a', '#7a3fd1', '#d9771f', '#0e8a9a'];
  const LAST_INSTRUCTOR_KEY = 'rds_booking_last_instructor';

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>'"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c]));
  const fmt = (iso, opts) => new Intl.DateTimeFormat('en-IN', { timeZone: TZ, ...opts }).format(new Date(iso));
  const timeOf = (iso) => fmt(iso, { hour: 'numeric', minute: '2-digit' });
  const todayYmd = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
  const addDays = (ymd, n) => { const d = new Date(ymd + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const dowOf = (ymd) => new Date(ymd + 'T00:00:00Z').getUTCDay();
  const ymdLabel = (ymd, opts) => new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', ...opts }).format(new Date(ymd + 'T00:00:00Z'));
  const money = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');
  const initials = (s) => String(s || '?').trim().split(/\s+/).slice(0, 2).map((x) => x[0]).join('').toUpperCase();
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
  };

  const state = {
    client: null, session: null, settings: {}, enrollments: [], enrollmentId: null,
    instructors: [], instructorId: null, date: null, slots: [], duration: 60, start: null,
    bookings: [], tab: 'upcoming', busy: false,
  };

  // ---------- toast ----------
  let toastTimer;
  function toast(msg, kind = '') {
    const t = $('toast');
    t.textContent = msg; t.className = 'bk-toast ' + kind; t.hidden = false;
    clearTimeout(toastTimer);
    if (kind !== 'error') toastTimer = setTimeout(() => { t.hidden = true; }, 6000);
    t.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  function friendly(error) {
    const m = String(error?.message || error || 'Something went wrong.');
    if (error?.code === 'PGRST202' || /function .*booking_.* does not exist|Could not find the function/i.test(m)) {
      return 'Online booking is being set up. Please call the school to book for now.';
    }
    return m;
  }

  // ---------- boot ----------
  async function init() {
    if (!window.supabase?.createClient || !window.RAJU_SUPABASE_URL) { toast('Booking service could not load. Please refresh the page.', 'error'); return; }
    state.client = window.supabase.createClient(window.RAJU_SUPABASE_URL, window.RAJU_SUPABASE_ANON_KEY);
    const { data: { session } } = await state.client.auth.getSession();
    if (!session) { location.href = '../student/?next=/booking/'; return; }
    state.session = session;

    $('logoutBtn').onclick = async () => { await state.client.auth.signOut(); location.href = '../student/'; };
    $('refreshBtn').onclick = () => { loadBookings(); if (state.instructorId) loadSlots(); };
    $('confirmBtn').onclick = confirmBooking;
    document.querySelectorAll('.bk-duration button').forEach((b) => (b.onclick = () => setDuration(Number(b.dataset.dur))));
    document.querySelectorAll('.bk-tabs button').forEach((b) => (b.onclick = () => { state.tab = b.dataset.tab; document.querySelectorAll('.bk-tabs button').forEach((x) => x.classList.toggle('active', x === b)); renderBookings(); }));
    document.querySelectorAll('.bk-scroll').forEach((b) => (b.onclick = () => $('dayStrip').scrollBy({ left: Number(b.dataset.dir) * 260, behavior: 'smooth' })));

    const [profile, settings] = await Promise.all([
      state.client.from('student_profiles').select('full_name').eq('id', session.user.id).maybeSingle(),
      state.client.from('school_settings').select('*').eq('id', 1).maybeSingle(),
    ]);
    $('studentName').textContent = (profile.data?.full_name || 'there').split(' ')[0];
    state.settings = settings.data || {};

    await loadCourses();
    await Promise.all([loadInstructors(), loadBookings()]);
    $('app').setAttribute('aria-busy', 'false');
  }

  // ---------- course packages ----------
  async function loadCourses() {
    const { data, error } = await state.client.rpc('booking_enrollment_usage');
    if (error) { if (error.code === 'PGRST202') toast(friendly(error), 'error'); return; }
    const today = todayYmd();
    state.enrollments = (data || []).filter((e) => e.status === 'active' && e.expires_on >= today);
    if (!state.enrollments.some((e) => e.id === state.enrollmentId)) state.enrollmentId = state.enrollments[0]?.id || null;
    renderCourses();
  }

  function renderCourses() {
    const card = $('courseCard'), list = $('courseList');
    const fee = Number(state.settings.hourly_class_fee || 0);
    if (!state.enrollments.length) {
      card.hidden = fee <= 0;
      $('courseHint').textContent = '';
      list.innerHTML = `<div class="bk-course"><div class="bk-course-top">Pay per class <span>${money(fee)} / hour</span></div><small>Ask the office about course packages to save on fees.</small></div>`;
      return;
    }
    card.hidden = false;
    const many = state.enrollments.length > 1;
    $('courseHint').textContent = many ? 'Tap the course you are booking for' : '';
    list.innerHTML = state.enrollments.map((e) => {
      const total = Number(e.total_hours), done = Number(e.hours_completed), booked = Number(e.hours_booked) - done, left = Number(e.hours_left);
      const vehicle = { car: 'Car', two_wheeler: 'Two wheeler', heavy: 'Heavy vehicle' }[e.vehicle_type] || e.vehicle_type;
      const tag = many ? 'button type="button"' : 'div';
      return `<${tag} class="bk-course ${many ? 'selectable' : ''} ${e.id === state.enrollmentId ? 'active' : ''}" data-id="${e.id}">
        <div class="bk-course-top">${esc(e.package_name)} <span>${vehicle}</span></div>
        <div class="bk-bar" aria-hidden="true"><i style="width:${(done / total) * 100}%"></i><i style="width:${(booked / total) * 100}%"></i></div>
        <small><b>${left}</b> of ${total} hours left · ${done} done · ${booked} booked · valid till ${ymdLabel(e.expires_on, { day: 'numeric', month: 'short', year: 'numeric' })}</small>
      </${many ? 'button' : 'div'}>`;
    }).join('');
    if (many) list.querySelectorAll('button.bk-course').forEach((b) => (b.onclick = () => {
      if (b.dataset.id === state.enrollmentId) return;
      state.enrollmentId = b.dataset.id; renderCourses(); clearSelection(); loadInstructors();
    }));
  }

  const currentEnrollment = () => state.enrollments.find((e) => e.id === state.enrollmentId) || null;

  // ---------- instructors ----------
  async function loadInstructors() {
    const enr = currentEnrollment();
    const { data, error } = await state.client.rpc('booking_instructors', { p_vehicle_type: enr?.vehicle_type || null, p_days: 7 });
    if (error) { $('instructorList').innerHTML = `<div class="bk-empty">${esc(friendly(error))}</div>`; return; }
    state.instructors = data || [];
    if (!state.instructors.some((i) => i.id === state.instructorId)) {
      const last = store.get(LAST_INSTRUCTOR_KEY);
      state.instructorId = state.instructors.some((i) => i.id === last) ? last : null;
    }
    renderInstructors();
    if (state.instructorId) openInstructor(state.instructorId, false);
    else $('slotCard').hidden = true;
  }

  function renderInstructors() {
    const root = $('instructorList');
    if (!state.instructors.length) { root.innerHTML = '<div class="bk-empty">No instructors are available for this course right now. Please call the school.</div>'; return; }
    root.innerHTML = state.instructors.map((i, n) => {
      const color = AVATAR_COLORS[n % AVATAR_COLORS.length];
      const avatar = i.photo_url
        ? `<img class="bk-avatar" src="${esc(i.photo_url)}" alt="">`
        : `<span class="bk-avatar" style="background:${color}">${esc(initials(i.name))}</span>`;
      const meta = [
        i.gender === 'female' ? 'Female instructor' : i.gender === 'male' ? 'Male instructor' : '',
        i.experience_years ? `${i.experience_years} yrs experience` : '',
        i.languages || '',
      ].filter(Boolean).map(esc).join('<br>');
      const free = Number(i.free_slots || 0);
      return `<button type="button" class="bk-ins" data-id="${i.id}" aria-pressed="${i.id === state.instructorId}">
        ${avatar}<strong>${esc(i.name)}</strong>${meta ? `<span class="meta">${meta}</span>` : ''}
        <span class="bk-free ${free ? '' : 'none'}">${free ? `${free} free slot${free === 1 ? '' : 's'}` : 'Fully booked this week'}</span>
      </button>`;
    }).join('');
    root.querySelectorAll('.bk-ins').forEach((b) => (b.onclick = () => openInstructor(b.dataset.id, true)));
  }

  function openInstructor(id, scroll) {
    state.instructorId = id;
    store.set(LAST_INSTRUCTOR_KEY, id);
    document.querySelectorAll('.bk-ins').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.id === id)));
    clearSelection();
    buildDays();
    $('slotCard').hidden = false;
    if (scroll) $('slotCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  const currentInstructor = () => state.instructors.find((i) => i.id === state.instructorId);

  // ---------- days ----------
  function buildDays() {
    const ins = currentInstructor(); if (!ins) return;
    const days = Math.min(Math.max(Number(state.settings.max_advance_days || 30), 1), 60);
    const today = todayYmd(), work = ins.work_days || [0, 1, 2, 3, 4, 5, 6];
    const list = Array.from({ length: days }, (_, n) => addDays(today, n));
    if (!list.includes(state.date) || !work.includes(dowOf(state.date))) state.date = list.find((d) => work.includes(dowOf(d))) || null;
    $('dayHint').textContent = `${ins.name} works ${workSummary(ins)}.`;
    const strip = $('dayStrip');
    strip.innerHTML = list.map((d, n) => {
      const off = !work.includes(dowOf(d));
      return `<button type="button" class="bk-day" role="option" data-d="${d}" aria-selected="${d === state.date}" ${off ? 'disabled title="Not working"' : ''}>
        <small>${n === 0 ? 'Today' : n === 1 ? 'Tmrw' : ymdLabel(d, { weekday: 'short' })}</small>
        <strong>${ymdLabel(d, { day: 'numeric' })}</strong><em>${ymdLabel(d, { month: 'short' })}</em></button>`;
    }).join('');
    strip.querySelectorAll('.bk-day:not(:disabled)').forEach((b) => (b.onclick = () => {
      state.date = b.dataset.d;
      strip.querySelectorAll('.bk-day').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
      clearSelection(); loadSlots();
    }));
    strip.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    loadSlots();
  }

  function workSummary(ins) {
    const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const w = (ins.work_days || []).slice().sort();
    const days = w.length === 7 ? 'every day' : w.length === 6 && !w.includes(0) ? 'Mon–Sat' : w.map((d) => names[d]).join(', ');
    const t = (s) => new Date('1970-01-01T' + s + 'Z').toLocaleTimeString('en-IN', { timeZone: 'UTC', hour: 'numeric', minute: '2-digit' });
    return `${days}, ${t(ins.work_start)} – ${t(ins.work_end)}`;
  }

  // ---------- slots ----------
  async function loadSlots() {
    const grid = $('slotGrid');
    if (!state.date) { grid.innerHTML = '<div class="bk-empty">This instructor has no working days in the booking window.</div>'; $('slotHint').textContent = '—'; return; }
    $('slotHint').textContent = ymdLabel(state.date, { weekday: 'long', day: 'numeric', month: 'long' });
    grid.innerHTML = '<div class="bk-empty">Checking live availability…</div>';
    const req = { id: state.instructorId, date: state.date };
    const { data, error } = await state.client.rpc('booking_day_slots', { p_instructor_id: req.id, p_date: req.date });
    if (req.id !== state.instructorId || req.date !== state.date) return; // user moved on
    if (error) { grid.innerHTML = `<div class="bk-empty">${esc(friendly(error))}</div>`; return; }
    state.slots = data || [];
    renderSlots();
  }

  function slotClass(s) {
    return { available: 'available', booked: 'booked', mine: 'mine' }[s.status] || 'off';
  }
  function slotNote(s) {
    return { booked: 'Booked', mine: 'Your class', unavailable: 'On leave', clash: 'You’re busy', closed: 'Closed' }[s.status] || '';
  }

  function renderSlots() {
    const grid = $('slotGrid');
    if (!state.slots.length) { grid.innerHTML = '<div class="bk-empty">Not working on this day.</div>'; return; }
    const freeCount = state.slots.filter((s) => s.status === 'available').length;
    const tailStart = state.start && state.duration === 120 ? new Date(new Date(state.start).getTime() + 3600e3).toISOString() : null;
    grid.innerHTML = state.slots.map((s) => {
      const iso = new Date(s.slot_start).toISOString();
      const sel = iso === state.start ? 'selected' : iso === tailStart ? 'selected-tail' : '';
      const cls = slotClass(s);
      return `<button type="button" class="bk-slot ${cls} ${sel}" data-start="${iso}" ${cls === 'available' ? '' : 'disabled'}>${timeOf(s.slot_start)}${slotNote(s) ? `<small>${slotNote(s)}</small>` : ''}</button>`;
    }).join('') + (freeCount ? '' : '<div class="bk-empty">No free slots on this day — try another day or instructor.</div>');
    grid.querySelectorAll('.bk-slot.available').forEach((b) => (b.onclick = () => pickSlot(b.dataset.start)));
  }

  function nextHourFree(startIso) {
    const t = new Date(startIso).getTime() + 3600e3;
    return state.slots.some((s) => new Date(s.slot_start).getTime() === t && s.status === 'available');
  }

  function pickSlot(iso) {
    if (state.duration === 120 && !nextHourFree(iso)) { toast('The next hour isn’t free for a 2-hour class. Pick another time or switch to 1 hour.', 'error'); return; }
    state.start = (state.start === iso) ? null : iso;
    renderSlots(); renderConfirm();
  }

  function setDuration(min) {
    state.duration = min;
    document.querySelectorAll('.bk-duration button').forEach((b) => { const on = Number(b.dataset.dur) === min; b.classList.toggle('active', on); b.setAttribute('aria-checked', String(on)); });
    if (state.start && min === 120 && !nextHourFree(state.start)) { state.start = null; toast('That slot can’t be extended to 2 hours. Pick a new time.'); }
    renderSlots(); renderConfirm();
  }

  function clearSelection() { state.start = null; renderConfirm(); }

  function renderConfirm() {
    const bar = $('confirmBar');
    if (!state.start) { bar.hidden = true; return; }
    const ins = currentInstructor(), end = new Date(new Date(state.start).getTime() + state.duration * 60e3).toISOString();
    const enr = currentEnrollment();
    $('confirmTitle').textContent = `${fmt(state.start, { weekday: 'short', day: 'numeric', month: 'short' })} · ${timeOf(state.start)} – ${timeOf(end)}`;
    $('confirmSub').textContent = `with ${ins?.name || 'instructor'} · ${state.duration / 60} hour${state.duration === 60 ? '' : 's'}` +
      (enr ? ` · from ${enr.package_name}` : Number(state.settings.hourly_class_fee) ? ` · ${money(state.settings.hourly_class_fee * state.duration / 60)}` : '');
    bar.hidden = false;
  }

  async function confirmBooking() {
    if (!state.start || state.busy) return;
    state.busy = true;
    const btn = $('confirmBtn'); btn.disabled = true; btn.textContent = 'Booking…';
    const { error } = await state.client.rpc('booking_create', {
      p_instructor_id: state.instructorId, p_start: state.start, p_duration_minutes: state.duration, p_enrollment_id: state.enrollmentId,
    });
    state.busy = false; btn.disabled = false; btn.textContent = 'Confirm booking';
    if (error) { toast(friendly(error), 'error'); state.start = null; renderConfirm(); loadSlots(); return; }
    const when = `${fmt(state.start, { weekday: 'long', day: 'numeric', month: 'short' })} at ${timeOf(state.start)}`;
    toast(state.settings.student_auto_approve
      ? `✅ Booked! Your class is confirmed for ${when}.`
      : `✅ Booking request sent for ${when}. The school will confirm it shortly.`, 'success');
    state.start = null; renderConfirm();
    await Promise.all([loadSlots(), loadBookings(), loadCourses()]);
    refreshFreeCounts();
  }

  async function refreshFreeCounts() {
    const enr = currentEnrollment();
    const { data } = await state.client.rpc('booking_instructors', { p_vehicle_type: enr?.vehicle_type || null, p_days: 7 });
    if (data) { state.instructors = data; renderInstructors(); }
  }

  // ---------- my classes ----------
  async function loadBookings() {
    const { data, error } = await state.client.from('bookings')
      .select('id,requested_start,requested_end,duration_minutes,status,attendance,skill_ratings,instructor_note,class_fee,instructors:assigned_instructor_id(name)')
      .eq('student_id', state.session.user.id).order('requested_start', { ascending: true });
    if (error) { $('classList').innerHTML = `<div class="bk-empty">${esc(friendly(error))}</div>`; return; }
    state.bookings = data || [];
    renderBookings(); renderNext();
  }

  function statusPill(b) {
    if (b.status === 'completed') return b.attendance === 'absent' ? ['absent', 'Missed'] : b.attendance === 'present' ? ['present', 'Attended'] : ['completed', 'Completed'];
    return { pending_payment: ['pending', 'Awaiting confirmation'], payment_recorded: ['pending', 'Awaiting confirmation'], approved: ['approved', 'Confirmed'], cancelled: ['cancelled', 'Cancelled'], rejected: ['rejected', 'Not approved'] }[b.status] || ['pending', b.status];
  }

  function renderBookings() {
    const now = Date.now(), cutoff = Number(state.settings.cancel_cutoff_hours || 0) * 3600e3;
    const upcoming = state.bookings.filter((b) => ACTIVE.includes(b.status) && new Date(b.requested_end).getTime() > now);
    const past = state.bookings.filter((b) => !upcoming.includes(b)).reverse().slice(0, 40);
    const rows = state.tab === 'upcoming' ? upcoming : past;
    const root = $('classList');
    if (!rows.length) { root.innerHTML = `<div class="bk-empty">${state.tab === 'upcoming' ? 'No upcoming classes. Book one above 👆' : 'No past classes yet.'}</div>`; return; }
    root.innerHTML = rows.map((b) => {
      const [cls, label] = statusPill(b);
      const canCancel = state.tab === 'upcoming' && new Date(b.requested_start).getTime() - now >= cutoff;
      const ratings = b.skill_ratings && typeof b.skill_ratings === 'object' ? Object.entries(b.skill_ratings).filter(([, v]) => Number(v) > 0) : [];
      return `<div class="bk-class">
        <div class="bk-date"><small>${fmt(b.requested_start, { month: 'short' })}</small><strong>${fmt(b.requested_start, { day: 'numeric' })}</strong><small>${fmt(b.requested_start, { weekday: 'short' })}</small></div>
        <div class="bk-class-info"><strong>${timeOf(b.requested_start)} – ${timeOf(b.requested_end)}</strong><span>${esc(b.instructors?.name || 'Instructor')} · ${b.duration_minutes / 60} hr</span><span class="bk-pill ${cls}">${label}</span></div>
        <div>${canCancel ? `<button type="button" class="bk-cancel" data-id="${b.id}">Cancel</button>` : ''}</div>
        ${ratings.length ? `<div class="bk-ratings">${ratings.map(([k, v]) => `<span>${esc(SKILLS[k] || k)} <b>${'★'.repeat(Math.min(5, Number(v)))}</b></span>`).join('')}</div>` : ''}
        ${b.instructor_note ? `<div class="bk-note">“${esc(b.instructor_note)}”</div>` : ''}
      </div>`;
    }).join('') + (state.tab === 'upcoming' && cutoff ? `<p class="bk-muted">Classes can be cancelled online up to ${state.settings.cancel_cutoff_hours} hours before the start. After that, please call the school.</p>` : '');
    root.querySelectorAll('.bk-cancel').forEach((btn) => (btn.onclick = () => cancelBooking(btn)));
  }

  async function cancelBooking(btn) {
    const b = state.bookings.find((x) => x.id === btn.dataset.id);
    if (!b || !confirm(`Cancel your class on ${fmt(b.requested_start, { weekday: 'long', day: 'numeric', month: 'short' })} at ${timeOf(b.requested_start)}?`)) return;
    btn.disabled = true; btn.textContent = 'Cancelling…';
    const { error } = await state.client.rpc('booking_cancel', { p_booking_id: b.id });
    if (error) { toast(friendly(error), 'error'); btn.disabled = false; btn.textContent = 'Cancel'; return; }
    toast('Class cancelled. The hour is back in your package.', 'success');
    await Promise.all([loadBookings(), loadCourses()]);
    if (state.instructorId) loadSlots();
    refreshFreeCounts();
  }

  function renderNext() {
    const now = Date.now();
    const next = state.bookings.find((b) => ACTIVE.includes(b.status) && new Date(b.requested_start).getTime() > now);
    const box = $('nextClass');
    if (!next) { box.hidden = true; return; }
    box.innerHTML = `<small>NEXT CLASS</small><strong>${fmt(next.requested_start, { weekday: 'short', day: 'numeric', month: 'short' })}, ${timeOf(next.requested_start)}</strong><br>with ${esc(next.instructors?.name || 'your instructor')}`;
    box.hidden = false;
  }

  init().catch((e) => { console.error(e); toast(friendly(e), 'error'); });
})();
