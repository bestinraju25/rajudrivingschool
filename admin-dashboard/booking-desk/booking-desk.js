/* Raju Driving School — Admin Booking Desk.
 * Day plan + attendance, book for a student (with repeats), packages,
 * instructor working hours and booking rules. Needs booking-v2-upgrade.sql.
 */
(async function () {
  'use strict';
  const A = window.RajuAdmin;
  const auth = await A.guard(); if (!auth) return;
  A.bindShell();
  const c = A.client, esc = A.esc;
  const TZ = 'Asia/Kolkata';
  const SKILLS = { steering: 'Steering', clutch: 'Clutch', gears: 'Gears', braking: 'Braking', reversing: 'Reversing', parking: 'Parking', road: 'Road driving', signals: 'Signals & rules' };
  const VEHICLES = { car: 'Car', two_wheeler: 'Two wheeler', heavy: 'Heavy vehicle' };
  const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const ACTIVE = ['pending_payment', 'payment_recorded', 'approved', 'completed'];
  const $ = (id) => document.getElementById(id);
  const fmt = (iso, o) => new Intl.DateTimeFormat('en-IN', { timeZone: TZ, ...o }).format(new Date(iso));
  const timeOf = (iso) => fmt(iso, { hour: 'numeric', minute: '2-digit' });
  const todayYmd = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
  const addDays = (ymd, n) => { const d = new Date(ymd + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const dowOf = (ymd) => new Date(ymd + 'T00:00:00Z').getUTCDay();
  const istIso = (ymd, hh = 0) => new Date(`${ymd}T${String(hh).padStart(2, '0')}:00:00+05:30`).toISOString();
  const hourOf = (t) => Number(String(t || '0').slice(0, 2));
  const money = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');
  const msgBox = $('adminMessage');
  function show(text, kind = '') { msgBox.textContent = text; msgBox.className = 'notice ' + kind; if (text) msgBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
  function friendly(e) {
    const m = String(e?.message || e || 'Something went wrong.');
    if (e?.code === 'PGRST202' || /booking_.* does not exist|Could not find the function|column .* does not exist|relation .*course_packages/i.test(m)) return 'Booking v2 database upgrade is not installed yet. Run booking-v2-upgrade.sql in Supabase → SQL Editor, then refresh.';
    return m;
  }

  const S = { students: [], studentByLabel: new Map(), instructors: [], packages: [], settings: {}, day: todayYmd(), dayBookings: [], att: null, bk: { studentId: null, enrollments: [], start: null, slots: [] } };

  // ---------- tabs ----------
  function openTab(name) {
    document.querySelectorAll('.bd-tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
    document.querySelectorAll('.bd-panel').forEach((p) => (p.hidden = p.dataset.panel !== name));
    history.replaceState(null, '', '#' + name);
  }
  document.querySelectorAll('.bd-tabs button').forEach((b) => (b.onclick = () => openTab(b.dataset.tab)));

  // ---------- shared data ----------
  async function loadBase() {
    const [st, ins, pk, se] = await Promise.all([
      c.from('student_profiles').select('id,full_name,phone,email').order('full_name'),
      c.from('instructors').select('*').order('name'),
      c.from('course_packages').select('*').order('vehicle_type').order('name'),
      c.from('school_settings').select('*').eq('id', 1).maybeSingle(),
    ]);
    for (const r of [st, ins, pk, se]) if (r.error) { show(friendly(r.error), 'error'); }
    S.students = st.data || []; S.instructors = ins.data || []; S.packages = pk.data || []; S.settings = se.data || {};
    S.studentByLabel = new Map();
    $('studentOptions').innerHTML = S.students.map((s) => {
      const label = `${s.full_name || 'Student'} · ${s.phone || s.email || s.id.slice(0, 6)}`;
      S.studentByLabel.set(label, s.id);
      return `<option value="${esc(label)}"></option>`;
    }).join('');
  }
  const activeInstructors = () => S.instructors.filter((i) => i.active);
  const studentName = (id) => S.students.find((s) => s.id === id)?.full_name || 'Student';
  const insName = (id) => S.instructors.find((i) => i.id === id)?.name || 'Instructor';

  // =====================================================================
  // DAY PLAN
  // =====================================================================
  $('dayDate').value = S.day;
  $('dayDate').onchange = (e) => { S.day = e.target.value || todayYmd(); loadDay(); };
  $('dayPrev').onclick = () => { S.day = addDays(S.day, -1); $('dayDate').value = S.day; loadDay(); };
  $('dayNext').onclick = () => { S.day = addDays(S.day, 1); $('dayDate').value = S.day; loadDay(); };
  $('dayToday').onclick = () => { S.day = todayYmd(); $('dayDate').value = S.day; loadDay(); };

  async function loadDay() {
    const from = istIso(S.day), to = istIso(addDays(S.day, 1));
    $('dayGrid').innerHTML = '<div class="bd-empty">Loading…</div>';
    const [b, u] = await Promise.all([
      c.from('bookings').select('*').gte('requested_start', from).lt('requested_start', to).in('status', ACTIVE).order('requested_start'),
      c.from('instructor_unavailability').select('*').lt('start_at', to).gt('end_at', from),
    ]);
    if (b.error || u.error) { $('dayGrid').innerHTML = `<div class="bd-empty">${esc(friendly(b.error || u.error))}</div>`; return; }
    S.dayBookings = b.data || [];
    renderDay(u.data || []);
  }

  function renderDay(leaves) {
    const ins = activeInstructors();
    const bs = S.dayBookings;
    const hours = bs.reduce((n, x) => n + (x.duration_minutes || 60) / 60, 0);
    $('dayKpis').innerHTML = `
      <div><small>Classes</small><strong>${bs.length}</strong></div>
      <div><small>Hours</small><strong>${hours}</strong></div>
      <div><small>Awaiting confirmation</small><strong>${bs.filter((x) => ['pending_payment', 'payment_recorded'].includes(x.status)).length}</strong></div>
      <div><small>Attendance marked</small><strong>${bs.filter((x) => x.attendance).length} / ${bs.length}</strong></div>`;
    if (!ins.length) { $('dayGrid').innerHTML = '<div class="bd-empty">No active instructors.</div>'; return; }
    const startH = Math.min(...ins.map((i) => hourOf(i.work_start ?? '08'))), endH = Math.max(...ins.map((i) => hourOf(i.work_end ?? '19')));
    const dow = dowOf(S.day);
    let html = `<div class="bd-grid" style="grid-template-columns:70px repeat(${ins.length},minmax(150px,1fr))"><div class="bd-gh"></div>`;
    html += ins.map((i) => `<div class="bd-gh">${esc(i.name)}</div>`).join('');
    for (let h = startH; h < endH; h++) {
      const slotStart = new Date(istIso(S.day, h)).getTime(), slotEnd = slotStart + 3600e3;
      html += `<div class="bd-gt">${new Date(slotStart).toLocaleTimeString('en-IN', { timeZone: TZ, hour: 'numeric' })}</div>`;
      for (const i of ins) {
        const working = (i.work_days || [0, 1, 2, 3, 4, 5, 6]).includes(dow) && h >= hourOf(i.work_start ?? '08') && h < hourOf(i.work_end ?? '19');
        const bk = bs.find((x) => x.assigned_instructor_id === i.id && new Date(x.requested_start).getTime() < slotEnd && new Date(x.requested_end).getTime() > slotStart);
        const leave = leaves.find((l) => l.instructor_id === i.id && new Date(l.start_at).getTime() < slotEnd && new Date(l.end_at).getTime() > slotStart);
        if (bk) {
          const first = new Date(bk.requested_start).getTime() >= slotStart;
          const cls = bk.attendance || (['pending_payment', 'payment_recorded'].includes(bk.status) ? 'pending' : '');
          const tag = bk.attendance === 'present' ? '✅ Present' : bk.attendance === 'absent' ? '❌ Absent' : cls === 'pending' ? 'Awaiting confirmation' : 'Confirmed';
          html += `<div><button type="button" class="bd-class ${cls} ${first ? '' : 'cont'}" data-id="${bk.id}"><strong>${esc(studentName(bk.student_id))}</strong><small>${first ? `${timeOf(bk.requested_start)}–${timeOf(bk.requested_end)} · ${tag}` : '↳ continued'}</small></button></div>`;
        } else if (leave) {
          html += `<div class="bd-cell-leave"><span>Leave${leave.reason ? ': ' + esc(leave.reason) : ''}</span></div>`;
        } else {
          html += `<div class="${working ? '' : 'bd-cell-off'}"></div>`;
        }
      }
    }
    $('dayGrid').innerHTML = html + '</div>';
    $('dayGrid').querySelectorAll('.bd-class').forEach((b) => (b.onclick = () => openAttendance(b.dataset.id)));
  }

  // ---------- attendance modal ----------
  const attModal = $('attModal'), attForm = $('attForm');
  attModal.querySelectorAll('[data-close]').forEach((x) => (x.onclick = () => (attModal.hidden = true)));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') attModal.hidden = true; });

  function openAttendance(id) {
    const b = S.dayBookings.find((x) => x.id === id); if (!b) return;
    S.att = { id, ratings: { ...(b.skill_ratings || {}) } };
    $('attTitle').textContent = studentName(b.student_id);
    $('attSub').textContent = `${fmt(b.requested_start, { weekday: 'short', day: 'numeric', month: 'short' })} · ${timeOf(b.requested_start)}–${timeOf(b.requested_end)} · ${insName(b.assigned_instructor_id)}`;
    attForm.attendance.value = b.attendance || 'present';
    attForm.note.value = b.instructor_note || '';
    $('attCancelBooking').hidden = b.status === 'completed';
    renderStars(); toggleSkills();
    attModal.hidden = false;
  }
  function toggleSkills() { $('attSkills').hidden = attForm.attendance.value !== 'present'; }
  attForm.querySelectorAll('input[name=attendance]').forEach((r) => (r.onchange = toggleSkills));
  function renderStars() {
    $('attSkills').innerHTML = Object.entries(SKILLS).map(([k, label]) => `<div class="bd-skill"><span>${label}</span><span class="bd-stars" data-k="${k}">${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-n="${n}" class="${(S.att.ratings[k] || 0) >= n ? 'on' : ''}" aria-label="${label} ${n} of 5">★</button>`).join('')}</span></div>`).join('');
    $('attSkills').querySelectorAll('.bd-stars button').forEach((btn) => (btn.onclick = () => {
      const k = btn.parentElement.dataset.k, n = Number(btn.dataset.n);
      S.att.ratings[k] = S.att.ratings[k] === n ? 0 : n; renderStars();
    }));
  }
  attForm.onsubmit = async (e) => {
    e.preventDefault();
    const ratings = Object.fromEntries(Object.entries(S.att.ratings).filter(([, v]) => v > 0));
    const { error } = await c.rpc('booking_mark_attendance', { p_booking_id: S.att.id, p_attendance: attForm.attendance.value, p_ratings: Object.keys(ratings).length ? ratings : null, p_note: attForm.note.value || null });
    if (error) { show(friendly(error), 'error'); return; }
    attModal.hidden = true; show('Attendance saved.', 'success'); loadDay();
  };
  $('attCancelBooking').onclick = async () => {
    const reason = prompt('Cancel this class? Optional reason:'); if (reason === null) return;
    const { error } = await c.rpc('booking_cancel', { p_booking_id: S.att.id, p_reason: reason || null });
    if (error) { show(friendly(error), 'error'); return; }
    attModal.hidden = true; show('Class cancelled. The hour is returned to the student\'s package.', 'success'); loadDay();
  };

  // =====================================================================
  // BOOK FOR STUDENT
  // =====================================================================
  $('bkRepeat').innerHTML = Array.from({ length: 30 }, (_, i) => `<option value="${i + 1}">${i === 0 ? 'Just this day' : `${i + 1} days in a row`}</option>`).join('');
  $('bkDate').value = todayYmd();

  function resolveStudent(input) { return S.studentByLabel.get(input.value) || null; }

  $('bkStudentSearch').addEventListener('change', async () => {
    S.bk.studentId = resolveStudent($('bkStudentSearch'));
    S.bk.start = null;
    const info = $('bkStudentInfo');
    if (!S.bk.studentId) { info.hidden = true; $('bkEnrollment').innerHTML = ''; renderBkInstructors(); loadBkSlots(); return; }
    const s = S.students.find((x) => x.id === S.bk.studentId);
    const { data, error } = await c.rpc('booking_enrollment_usage', { p_student_id: S.bk.studentId });
    if (error) { show(friendly(error), 'error'); }
    const today = todayYmd();
    S.bk.enrollments = (data || []).filter((e) => e.status === 'active' && e.expires_on >= today);
    info.innerHTML = `<strong>${esc(s.full_name)}</strong> · ${esc(s.phone || s.email || '')}<br>` +
      (S.bk.enrollments.length ? S.bk.enrollments.map((e) => `${esc(e.package_name)}: <b>${e.hours_left}</b> of ${e.total_hours} h left (till ${e.expires_on})`).join('<br>') : 'No active package · pay per class');
    info.hidden = false;
    $('bkEnrollment').innerHTML = S.bk.enrollments.map((e) => `<option value="${e.id}">${esc(e.package_name)} — ${e.hours_left} h left</option>`).join('') +
      `<option value="">No package (pay per class ${money(S.settings.hourly_class_fee)}/h)</option>`;
    renderBkInstructors(); loadBkSlots();
  });
  $('bkEnrollment').onchange = () => { renderBkInstructors(); loadBkSlots(); };
  ['bkInstructor', 'bkDate'].forEach((id) => ($(id).onchange = () => { S.bk.start = null; loadBkSlots(); }));
  $('bkDuration').onchange = () => { if (S.bk.start && Number($('bkDuration').value) === 120 && !bkNextFree(S.bk.start)) S.bk.start = null; renderBkSlots(); };
  $('bkRepeat').onchange = renderBkSummary; $('bkNote').oninput = renderBkSummary;

  function renderBkInstructors() {
    const enr = S.bk.enrollments.find((e) => e.id === $('bkEnrollment').value);
    const list = activeInstructors().filter((i) => !enr || (i.vehicle_types || []).includes(enr.vehicle_type));
    const prev = $('bkInstructor').value;
    $('bkInstructor').innerHTML = list.map((i) => `<option value="${i.id}">${esc(i.name)}</option>`).join('');
    if (list.some((i) => i.id === prev)) $('bkInstructor').value = prev;
  }

  async function loadBkSlots() {
    const root = $('bkSlots');
    if (!S.bk.studentId || !$('bkInstructor').value || !$('bkDate').value) { root.innerHTML = '<div class="bd-empty">Choose a student, instructor and date.</div>'; S.bk.slots = []; renderBkSummary(); return; }
    $('bkSlotHint').textContent = `${insName($('bkInstructor').value)} · ${new Date($('bkDate').value + 'T00:00:00Z').toLocaleDateString('en-IN', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' })}`;
    root.innerHTML = '<div class="bd-empty">Loading…</div>';
    const { data, error } = await c.rpc('booking_day_slots', { p_instructor_id: $('bkInstructor').value, p_date: $('bkDate').value, p_student_id: S.bk.studentId });
    if (error) { root.innerHTML = `<div class="bd-empty">${esc(friendly(error))}</div>`; return; }
    S.bk.slots = data || [];
    renderBkSlots();
  }
  function bkNextFree(iso) { const t = new Date(iso).getTime() + 3600e3; return S.bk.slots.some((s) => new Date(s.slot_start).getTime() === t && ['available', 'closed'].includes(s.status)); }
  function renderBkSlots() {
    const root = $('bkSlots');
    if (!S.bk.slots.length) { root.innerHTML = '<div class="bd-empty">Instructor is not working on this day.</div>'; renderBkSummary(); return; }
    const note = { booked: 'Booked', mine: 'Student’s class', unavailable: 'Leave', clash: 'Student busy' };
    root.innerHTML = S.bk.slots.map((s) => {
      const iso = new Date(s.slot_start).toISOString();
      const free = s.status === 'available' || (s.status === 'closed' && new Date(s.slot_start) > new Date()); // admin may book inside the notice period
      return `<button type="button" class="bd-slot ${s.status} ${iso === S.bk.start ? 'selected' : ''}" data-start="${iso}" ${free ? '' : 'disabled'}>${timeOf(s.slot_start)}${note[s.status] ? `<small>${note[s.status]}</small>` : ''}</button>`;
    }).join('');
    root.querySelectorAll('.bd-slot:not(:disabled)').forEach((b) => (b.onclick = () => {
      if (Number($('bkDuration').value) === 120 && !bkNextFree(b.dataset.start)) { show('The next hour is not free for a 2-hour class.', 'error'); return; }
      S.bk.start = S.bk.start === b.dataset.start ? null : b.dataset.start; renderBkSlots();
    }));
    renderBkSummary();
  }
  function renderBkSummary() {
    const box = $('bkSummary'), btn = $('bkSubmit');
    if (!S.bk.start) { box.hidden = true; btn.disabled = true; return; }
    const dur = Number($('bkDuration').value), rep = Number($('bkRepeat').value);
    const end = new Date(new Date(S.bk.start).getTime() + dur * 60e3).toISOString();
    box.innerHTML = `<strong>${esc(studentName(S.bk.studentId))}</strong> with <strong>${esc(insName($('bkInstructor').value))}</strong><br>${fmt(S.bk.start, { weekday: 'short', day: 'numeric', month: 'short' })}, ${timeOf(S.bk.start)}–${timeOf(end)}` +
      (rep > 1 ? `<br>Repeats daily until ${fmt(new Date(new Date(S.bk.start).getTime() + (rep - 1) * 864e5).toISOString(), { weekday: 'short', day: 'numeric', month: 'short' })} (${rep} days). Days that clash or are off are skipped.` : '');
    box.hidden = false; btn.disabled = false;
    btn.textContent = rep > 1 ? `Book ${rep} classes` : 'Book class';
  }
  $('bkSubmit').onclick = async () => {
    const btn = $('bkSubmit'); btn.disabled = true; btn.textContent = 'Booking…';
    const { data, error } = await c.rpc('booking_create', {
      p_instructor_id: $('bkInstructor').value, p_start: S.bk.start, p_duration_minutes: Number($('bkDuration').value),
      p_student_id: S.bk.studentId, p_repeat_days: Number($('bkRepeat').value), p_enrollment_id: $('bkEnrollment').value || null, p_note: $('bkNote').value || null,
    });
    btn.textContent = 'Book class';
    if (error) { $('bkResult').innerHTML = `<div class="notice error">${esc(friendly(error))}</div>`; btn.disabled = false; return; }
    const created = (data?.created || []).length, skipped = data?.skipped || [];
    $('bkResult').innerHTML = `<div class="notice success">✅ ${created} class${created === 1 ? '' : 'es'} booked and confirmed.</div>` +
      (skipped.length ? `<div>Skipped ${skipped.length}:<ul>${skipped.map((s) => `<li>${esc(s.date)} — ${esc(s.reason)}</li>`).join('')}</ul></div>` : '');
    S.bk.start = null;
    $('bkStudentSearch').dispatchEvent(new Event('change')); // refresh hours left + slots
    loadDay();
  };

  // =====================================================================
  // PACKAGES
  // =====================================================================
  const pkgForm = $('pkgForm');
  function renderPackages() {
    $('pkgList').innerHTML = S.packages.length ? `<table class="admin-table"><thead><tr><th>Package</th><th>Vehicle</th><th>Hours</th><th>Valid</th><th>Fee</th><th></th></tr></thead><tbody>${S.packages.map((p) => `<tr><td><strong>${esc(p.name)}</strong>${p.description ? `<br><small>${esc(p.description)}</small>` : ''}</td><td>${VEHICLES[p.vehicle_type] || p.vehicle_type}</td><td>${p.total_hours}</td><td>${p.validity_days} days</td><td>${money(p.fee)}</td><td><span class="pill ${p.active ? 'green' : 'red'}">${p.active ? 'Active' : 'Hidden'}</span> <button type="button" class="admin-btn secondary pkg-edit" data-id="${p.id}">Edit</button></td></tr>`).join('')}</tbody></table>` : '<div class="bd-empty">No packages yet. Add one on the right.</div>';
    $('pkgList').querySelectorAll('.pkg-edit').forEach((b) => (b.onclick = () => {
      const p = S.packages.find((x) => x.id === b.dataset.id);
      for (const k of ['id', 'name', 'vehicle_type', 'total_hours', 'validity_days', 'fee', 'description']) pkgForm[k].value = p[k] ?? '';
      pkgForm.active.checked = p.active; $('pkgFormTitle').textContent = 'Edit package'; pkgForm.scrollIntoView({ behavior: 'smooth' });
    }));
    $('enPackage').innerHTML = S.packages.filter((p) => p.active).map((p) => `<option value="${p.id}">${esc(p.name)} · ${p.total_hours} h · ${money(p.fee)}</option>`).join('');
  }
  $('pkgReset').onclick = () => { pkgForm.reset(); pkgForm.id.value = ''; $('pkgFormTitle').textContent = 'Add package'; };
  pkgForm.onsubmit = async (e) => {
    e.preventDefault();
    const row = { name: pkgForm.name.value.trim(), vehicle_type: pkgForm.vehicle_type.value, total_hours: Number(pkgForm.total_hours.value), validity_days: Number(pkgForm.validity_days.value), fee: Number(pkgForm.fee.value), description: pkgForm.description.value.trim() || null, active: pkgForm.active.checked };
    const q = pkgForm.id.value ? c.from('course_packages').update(row).eq('id', pkgForm.id.value) : c.from('course_packages').insert(row);
    const { error } = await q;
    if (error) { show(friendly(error), 'error'); return; }
    show('Package saved.', 'success'); $('pkgReset').click();
    const { data } = await c.from('course_packages').select('*').order('vehicle_type').order('name'); S.packages = data || []; renderPackages();
  };
  $('enStart').value = todayYmd();
  $('enrollForm').onsubmit = async (e) => {
    e.preventDefault();
    const sid = resolveStudent($('enStudentSearch'));
    if (!sid) { show('Pick the student from the suggestions list.', 'error'); return; }
    const { error } = await c.rpc('booking_enroll_student', { p_student_id: sid, p_package_id: $('enPackage').value, p_starts_on: $('enStart').value });
    if (error) { show(friendly(error), 'error'); return; }
    show(`${studentName(sid)} enrolled. They can now book against this package at /booking/.`, 'success');
    e.target.reset(); $('enStart').value = todayYmd();
  };

  // =====================================================================
  // INSTRUCTOR HOURS
  // =====================================================================
  function renderInstructorEditor() {
    $('insEditor').innerHTML = S.instructors.map((i) => `
      <form class="bd-ins admin-form" data-id="${i.id}">
        <h3>${esc(i.name)} <span class="pill ${i.active ? 'green' : 'red'}">${i.active ? 'Active' : 'Inactive'}</span></h3>
        <div class="form-grid">
          <label>Gender<select name="gender"><option value="">—</option><option value="male" ${i.gender === 'male' ? 'selected' : ''}>Male</option><option value="female" ${i.gender === 'female' ? 'selected' : ''}>Female</option></select></label>
          <label>Experience (years)<input name="experience_years" type="number" min="0" max="60" value="${i.experience_years ?? ''}"></label>
        </div>
        <label>Languages<input name="languages" value="${esc(i.languages || '')}" placeholder="Malayalam, English"></label>
        <label>Teaches</label>
        <div class="bd-days">${Object.entries(VEHICLES).map(([k, v]) => `<label><input type="checkbox" name="vt" value="${k}" ${(i.vehicle_types || []).includes(k) ? 'checked' : ''}><span>${v}</span></label>`).join('')}</div>
        <label>Working days</label>
        <div class="bd-days">${DOW.map((d, n) => `<label><input type="checkbox" name="wd" value="${n}" ${(i.work_days || []).includes(n) ? 'checked' : ''}><span>${d}</span></label>`).join('')}</div>
        <div class="form-grid">
          <label>Starts<input name="work_start" type="time" step="3600" value="${String(i.work_start || '08:00').slice(0, 5)}"></label>
          <label>Ends<input name="work_end" type="time" step="3600" value="${String(i.work_end || '19:00').slice(0, 5)}"></label>
        </div>
        <label>Photo URL (optional)<input name="photo_url" type="url" value="${esc(i.photo_url || '')}" placeholder="https://…/photo.jpg"></label>
        <button class="admin-btn" type="submit">Save ${esc(i.name)}</button>
      </form>`).join('') || '<div class="bd-empty">No instructors yet. Add them on the Instructors page.</div>';
    $('insEditor').querySelectorAll('form').forEach((f) => (f.onsubmit = async (e) => {
      e.preventDefault();
      const vt = [...f.querySelectorAll('[name=vt]:checked')].map((x) => x.value), wd = [...f.querySelectorAll('[name=wd]:checked')].map((x) => Number(x.value));
      if (!vt.length) { show('Pick at least one vehicle type.', 'error'); return; }
      if (f.work_end.value <= f.work_start.value) { show('End time must be after start time.', 'error'); return; }
      const { error } = await c.from('instructors').update({
        gender: f.gender.value || null, experience_years: f.experience_years.value === '' ? null : Number(f.experience_years.value),
        languages: f.languages.value.trim() || null, vehicle_types: vt, work_days: wd,
        work_start: f.work_start.value.slice(0, 2) + ':00', work_end: f.work_end.value.slice(0, 2) + ':00', photo_url: f.photo_url.value.trim() || null,
      }).eq('id', f.dataset.id);
      if (error) { show(friendly(error), 'error'); return; }
      show('Instructor saved. Slots are rounded to whole hours.', 'success');
      const { data } = await c.from('instructors').select('*').order('name'); S.instructors = data || []; renderInstructorEditor(); renderBkInstructors(); loadDay();
    }));
  }

  // =====================================================================
  // RULES
  // =====================================================================
  const rulesForm = $('rulesForm');
  const RULE_FIELDS = ['hourly_class_fee', 'min_notice_hours', 'max_advance_days', 'cancel_cutoff_hours', 'max_hours_per_day'];
  function renderRules() {
    RULE_FIELDS.forEach((k) => (rulesForm[k].value = S.settings[k] ?? ''));
    rulesForm.student_auto_approve.checked = !!S.settings.student_auto_approve;
  }
  rulesForm.onsubmit = async (e) => {
    e.preventDefault();
    const row = Object.fromEntries(RULE_FIELDS.map((k) => [k, Number(rulesForm[k].value || 0)]));
    row.student_auto_approve = rulesForm.student_auto_approve.checked; row.updated_at = new Date().toISOString();
    const { error } = await c.from('school_settings').update(row).eq('id', 1);
    if (error) { show(friendly(error), 'error'); return; }
    Object.assign(S.settings, row); show('Booking rules saved.', 'success');
  };

  // ---------- boot ----------
  await loadBase();
  renderPackages(); renderInstructorEditor(); renderRules(); renderBkInstructors(); loadBkSlots();
  openTab(['day', 'book', 'packages', 'instructors', 'rules'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'day');
  loadDay();
})();
