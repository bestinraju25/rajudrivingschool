/* Raju Driving School — booking tools inside the existing admin pages.
 * Bookings page:    Today (day plan + attendance), New booking, Packages, Rules
 * Instructors page: Hours & app login
 * Each panel is a <div data-tool="..."> and builds its own markup.
 * Needs booking-v2-upgrade.sql, booking-v3-instructor-login.sql and booking-v4-instructor-pin-login.sql.
 */
(async function () {
  'use strict';
  const A = window.RajuAdmin;
  const auth = await A.guard(); if (!auth) return;
  const c = A.client, esc = A.esc;
  const TZ = 'Asia/Kolkata';
  const SKILLS = { steering: 'Steering', clutch: 'Clutch', gears: 'Gears', braking: 'Braking', reversing: 'Reversing', parking: 'Parking', road: 'Road driving', signals: 'Signals & rules' };
  const VEH = { car: 'Car', two_wheeler: 'Two wheeler', heavy: 'Heavy' };
  const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const LIVE = ['pending_payment', 'payment_recorded', 'approved', 'completed'];
  const fmt = (iso, o) => new Intl.DateTimeFormat('en-IN', { timeZone: TZ, ...o }).format(new Date(iso));
  const time = (iso) => fmt(iso, { hour: 'numeric', minute: '2-digit' }).replace(':00', '');
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
  const addDays = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const dow = (d) => new Date(d + 'T00:00:00Z').getUTCDay();
  const ist = (d, h = 0) => new Date(`${d}T${String(h).padStart(2, '0')}:00:00+05:30`).toISOString();
  const hr = (t) => Number(String(t || '0').slice(0, 2));
  const money = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');
  const msg = document.getElementById('adminMessage');
  function show(t, k = '') { if (!msg) return; msg.textContent = t; msg.className = 'notice ' + k; if (t) msg.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
  const friendly = (e) => { const m = String(e?.message || e || 'Something went wrong.'); return e?.code === 'PGRST202' || /Could not find the function|column .* does not exist/i.test(m) ? 'Booking database upgrade missing — run the booking-v2/v3/v4 SQL files in Supabase.' : m; };
  const panel = (name) => document.querySelector(`[data-tool="${name}"]`);

  // ---------- page tabs (any .bt-tabs on the page) ----------
  document.querySelectorAll('.bt-tabs').forEach((bar) => {
    const open = (name) => {
      bar.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.open === name));
      document.querySelectorAll('[data-pane]').forEach((p) => (p.hidden = p.dataset.pane !== name));
      history.replaceState(null, '', '#' + name);
    };
    bar.querySelectorAll('button').forEach((b) => (b.onclick = () => open(b.dataset.open)));
    const want = location.hash.slice(1);
    open(bar.querySelector(`[data-open="${want}"]`) ? want : bar.querySelector('button').dataset.open);
  });

  // ---------- shared data ----------
  const D = { students: [], byLabel: new Map(), ins: [], pk: [], settings: {} };
  async function loadBase() {
    const [s, i, p, st] = await Promise.all([
      c.from('student_profiles').select('id,full_name,phone,email').order('full_name'),
      c.from('instructors').select('*').order('name'),
      c.from('course_packages').select('*').order('vehicle_type').order('name'),
      c.from('school_settings').select('*').eq('id', 1).maybeSingle(),
    ]);
    const err = [s, i, p, st].find((r) => r.error); if (err) show(friendly(err.error), 'error');
    D.students = s.data || []; D.ins = i.data || []; D.pk = p.data || []; D.settings = st.data || {};
    D.byLabel = new Map();
    let dl = document.getElementById('btStudents');
    if (!dl) { dl = document.createElement('datalist'); dl.id = 'btStudents'; document.body.appendChild(dl); }
    dl.innerHTML = D.students.map((x) => { const l = `${x.full_name || 'Student'} · ${x.phone || x.email || x.id.slice(0, 6)}`; D.byLabel.set(l, x.id); return `<option value="${esc(l)}">`; }).join('');
  }
  const activeIns = () => D.ins.filter((i) => i.active);
  const sName = (id) => D.students.find((s) => s.id === id)?.full_name || 'Student';
  const iName = (id) => D.ins.find((i) => i.id === id)?.name || 'Instructor';
  const studentPicker = (id) => `<input id="${id}" list="btStudents" placeholder="Type student name or phone…" autocomplete="off">`;

  await loadBase();

  // =====================================================================
  // TODAY — day plan + attendance
  // =====================================================================
  const dayEl = panel('today');
  if (dayEl) {
    let day = today(), rows = [];
    dayEl.innerHTML = `
      <div class="bt-bar"><div class="bt-daynav"><button class="admin-btn secondary" data-d="-1">‹</button><input type="date" id="btDay"><button class="admin-btn secondary" data-d="1">›</button><button class="admin-btn secondary" data-d="0">Today</button></div><div class="bt-kpis" id="btKpis"></div></div>
      <div class="bt-grid-wrap" id="btGrid"></div>
      <p class="bt-hint">Tap a class to mark attendance and rate skills. Instructors can also do this from their app at <b>/instructor/</b>.</p>`;
    const dayIn = dayEl.querySelector('#btDay'); dayIn.value = day;
    dayIn.onchange = () => { day = dayIn.value || today(); load(); };
    dayEl.querySelectorAll('[data-d]').forEach((b) => (b.onclick = () => { const n = Number(b.dataset.d); day = n ? addDays(day, n) : today(); dayIn.value = day; load(); }));

    async function load() {
      const from = ist(day), to = ist(addDays(day, 1));
      dayEl.querySelector('#btGrid').innerHTML = '<div class="bt-empty">Loading…</div>';
      const [b, u] = await Promise.all([
        c.from('bookings').select('*').gte('requested_start', from).lt('requested_start', to).in('status', LIVE).order('requested_start'),
        c.from('instructor_unavailability').select('*').lt('start_at', to).gt('end_at', from),
      ]);
      if (b.error || u.error) { dayEl.querySelector('#btGrid').innerHTML = `<div class="bt-empty">${esc(friendly(b.error || u.error))}</div>`; return; }
      rows = b.data || []; render(u.data || []);
    }
    function render(leaves) {
      const ins = activeIns(), hours = rows.reduce((n, x) => n + (x.duration_minutes || 60) / 60, 0);
      const toMark = rows.filter((x) => !x.attendance && new Date(x.requested_start) < new Date()).length;
      dayEl.querySelector('#btKpis').innerHTML = `<span><b>${rows.length}</b> classes</span><span><b>${hours}</b> hours</span><span class="${toMark ? 'warn' : ''}"><b>${toMark}</b> to mark</span>`;
      if (!ins.length) { dayEl.querySelector('#btGrid').innerHTML = '<div class="bt-empty">No active instructors.</div>'; return; }
      const sH = Math.min(...ins.map((i) => hr(i.work_start ?? '08'))), eH = Math.max(...ins.map((i) => hr(i.work_end ?? '19'))), wd = dow(day);
      let h = `<div class="bt-grid" style="grid-template-columns:58px repeat(${ins.length},minmax(130px,1fr))"><div class="bt-gh"></div>${ins.map((i) => `<div class="bt-gh">${esc(i.name)}</div>`).join('')}`;
      for (let x = sH; x < eH; x++) {
        const s0 = new Date(ist(day, x)).getTime(), s1 = s0 + 3600e3;
        h += `<div class="bt-gt">${x % 12 || 12}${x < 12 ? 'am' : 'pm'}</div>`;
        for (const i of ins) {
          const on = (i.work_days || []).includes(wd) && x >= hr(i.work_start) && x < hr(i.work_end);
          const bk = rows.find((r) => r.assigned_instructor_id === i.id && new Date(r.requested_start).getTime() < s1 && new Date(r.requested_end).getTime() > s0);
          const lv = leaves.find((l) => l.instructor_id === i.id && new Date(l.start_at).getTime() < s1 && new Date(l.end_at).getTime() > s0);
          if (bk) {
            const first = new Date(bk.requested_start).getTime() >= s0;
            const cls = bk.attendance || (['pending_payment', 'payment_recorded'].includes(bk.status) ? 'wait' : 'ok');
            const tag = bk.attendance === 'present' ? '✅' : bk.attendance === 'absent' ? '❌' : cls === 'wait' ? 'Needs approval' : '';
            h += `<div><button class="bt-cls ${cls} ${first ? '' : 'cont'}" data-id="${bk.id}"><b>${esc(sName(bk.student_id))}</b><small>${first ? `${time(bk.requested_start)}–${time(bk.requested_end)} ${tag}` : '↳'}</small></button></div>`;
          } else if (lv) h += `<div class="bt-leave">Leave</div>`;
          else h += `<div class="${on ? '' : 'bt-off'}"></div>`;
        }
      }
      dayEl.querySelector('#btGrid').innerHTML = h + '</div>';
      dayEl.querySelectorAll('.bt-cls').forEach((b) => (b.onclick = () => openMark(rows.find((r) => r.id === b.dataset.id))));
    }

    // attendance modal
    const modal = document.createElement('div');
    modal.className = 'bt-modal'; modal.hidden = true;
    modal.innerHTML = `<div class="bt-modal-bg" data-x></div><form class="bt-modal-box">
      <div class="bt-modal-head"><div><h2 id="btmName"></h2><p id="btmInfo"></p></div><button type="button" class="bt-x" data-x>×</button></div>
      <div class="bt-att"><label><input type="radio" name="att" value="present" checked><span>✅ Present</span></label><label><input type="radio" name="att" value="absent"><span>❌ Absent</span></label></div>
      <div class="bt-rate" id="btmRate"></div>
      <label class="bt-field">Note for student<textarea name="note" rows="2" maxlength="500"></textarea></label>
      <div class="bt-row"><button class="admin-btn success" type="submit">Save</button><button class="admin-btn secondary" type="button" id="btmCancel">Cancel class</button></div></form>`;
    document.body.appendChild(modal);
    const mf = modal.querySelector('form'); let cur = null, rate = {};
    modal.querySelectorAll('[data-x]').forEach((x) => (x.onclick = () => (modal.hidden = true)));
    mf.querySelectorAll('[name=att]').forEach((r) => (r.onchange = () => (modal.querySelector('#btmRate').hidden = mf.att.value !== 'present')));
    function openMark(b) {
      cur = b; rate = { ...(b.skill_ratings || {}) };
      modal.querySelector('#btmName').textContent = sName(b.student_id);
      modal.querySelector('#btmInfo').textContent = `${fmt(b.requested_start, { weekday: 'short', day: 'numeric', month: 'short' })} · ${time(b.requested_start)}–${time(b.requested_end)} · ${iName(b.assigned_instructor_id)}`;
      mf.att.value = b.attendance || 'present'; mf.note.value = b.instructor_note || '';
      modal.querySelector('#btmRate').hidden = mf.att.value !== 'present';
      modal.querySelector('#btmCancel').hidden = b.status === 'completed';
      drawRate(); modal.hidden = false;
    }
    function drawRate() {
      const box = modal.querySelector('#btmRate');
      box.innerHTML = Object.entries(SKILLS).map(([k, l]) => `<div class="bt-rate-row"><span>${l}</span><span class="bt-dots" data-k="${k}">${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-n="${n}" class="${(rate[k] || 0) >= n ? 'on' : ''}">${n}</button>`).join('')}</span></div>`).join('');
      box.querySelectorAll('.bt-dots button').forEach((b) => (b.onclick = () => { const k = b.parentElement.dataset.k, n = Number(b.dataset.n); rate[k] = rate[k] === n ? 0 : n; drawRate(); }));
    }
    mf.onsubmit = async (e) => {
      e.preventDefault();
      const r = Object.fromEntries(Object.entries(rate).filter(([, v]) => v > 0));
      const { error } = await c.rpc('booking_mark_attendance', { p_booking_id: cur.id, p_attendance: mf.att.value, p_ratings: Object.keys(r).length ? r : null, p_note: mf.note.value || null });
      if (error) { show(friendly(error), 'error'); return; }
      modal.hidden = true; show('Attendance saved.', 'success'); load();
    };
    modal.querySelector('#btmCancel').onclick = async () => {
      const why = prompt('Cancel this class? Reason (optional):'); if (why === null) return;
      const { error } = await c.rpc('booking_cancel', { p_booking_id: cur.id, p_reason: why || null });
      if (error) { show(friendly(error), 'error'); return; }
      modal.hidden = true; show('Class cancelled — the hour goes back to the student\'s package.', 'success'); load();
    };
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') modal.hidden = true; });
    window.addEventListener('bt:booked', load);
    load();
  }

  // =====================================================================
  // NEW BOOKING — book for a student (with repeats)
  // =====================================================================
  const newEl = panel('new');
  if (newEl) {
    newEl.innerHTML = `<div class="bt-new">
      <div class="bt-col">
        <label class="bt-field">Student${studentPicker('bnStudent')}</label>
        <div id="bnInfo" class="bt-info" hidden></div>
        <div class="bt-two"><label class="bt-field">Package<select id="bnPkg"></select></label><label class="bt-field">Instructor<select id="bnIns"></select></label></div>
        <div class="bt-two"><label class="bt-field">Date<input type="date" id="bnDate"></label><label class="bt-field">Length<select id="bnDur"><option value="60">1 hour</option><option value="120">2 hours</option></select></label></div>
        <label class="bt-field">Repeat<select id="bnRep">${Array.from({ length: 30 }, (_, i) => `<option value="${i + 1}">${i ? `Every day for ${i + 1} days` : 'Only this day'}</option>`).join('')}</select></label>
      </div>
      <div class="bt-col">
        <div class="bt-field">Time <span id="bnHint" class="bt-sub"></span></div>
        <div id="bnSlots" class="bt-slots"><div class="bt-empty">Pick a student first.</div></div>
        <button class="admin-btn bt-go" id="bnGo" disabled>Book</button>
        <div id="bnOut"></div>
      </div></div>`;
    const q = (id) => newEl.querySelector('#' + id);
    let sid = null, enr = [], slots = [], start = null;
    q('bnDate').value = today();
    q('bnStudent').onchange = async () => {
      sid = D.byLabel.get(q('bnStudent').value) || null; start = null; q('bnOut').innerHTML = '';
      if (!sid) { q('bnInfo').hidden = true; q('bnPkg').innerHTML = ''; fillIns(); loadSlots(); return; }
      const { data, error } = await c.rpc('booking_enrollment_usage', { p_student_id: sid });
      if (error) show(friendly(error), 'error');
      enr = (data || []).filter((e) => e.status === 'active' && e.expires_on >= today());
      q('bnInfo').innerHTML = enr.length ? enr.map((e) => `<b>${esc(e.package_name)}</b>: ${e.hours_left} of ${e.total_hours} h left`).join('<br>') : 'No package — pay per class';
      q('bnInfo').hidden = false;
      q('bnPkg').innerHTML = enr.map((e) => `<option value="${e.id}">${esc(e.package_name)} (${e.hours_left} h left)</option>`).join('') + `<option value="">No package (${money(D.settings.hourly_class_fee)}/h)</option>`;
      fillIns(); loadSlots();
    };
    function fillIns() {
      const e = enr.find((x) => x.id === q('bnPkg').value), prev = q('bnIns').value;
      const list = activeIns().filter((i) => !e || (i.vehicle_types || []).includes(e.vehicle_type));
      q('bnIns').innerHTML = list.map((i) => `<option value="${i.id}">${esc(i.name)}</option>`).join('');
      if (list.some((i) => i.id === prev)) q('bnIns').value = prev;
    }
    q('bnPkg').onchange = () => { fillIns(); loadSlots(); };
    q('bnIns').onchange = q('bnDate').onchange = () => { start = null; loadSlots(); };
    q('bnDur').onchange = () => { if (start && !okStart(start)) start = null; draw(); };
    q('bnRep').onchange = draw;
    async function loadSlots() {
      if (!sid || !q('bnIns').value || !q('bnDate').value) { q('bnSlots').innerHTML = '<div class="bt-empty">Pick a student first.</div>'; slots = []; draw(); return; }
      q('bnSlots').innerHTML = '<div class="bt-empty">Loading…</div>';
      const { data, error } = await c.rpc('booking_day_slots', { p_instructor_id: q('bnIns').value, p_date: q('bnDate').value, p_student_id: sid });
      if (error) { q('bnSlots').innerHTML = `<div class="bt-empty">${esc(friendly(error))}</div>`; return; }
      slots = data || []; draw();
    }
    const isFree = (s) => s.status === 'available' || (s.status === 'closed' && new Date(s.slot_start) > new Date());
    const okStart = (iso) => Number(q('bnDur').value) === 60 || slots.some((s) => new Date(s.slot_start).getTime() === new Date(iso).getTime() + 3600e3 && isFree(s));
    function draw() {
      q('bnHint').textContent = q('bnIns').value && q('bnDate').value ? `· ${iName(q('bnIns').value)}, ${new Date(q('bnDate').value + 'T00:00:00Z').toLocaleDateString('en-IN', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' })}` : '';
      if (sid && !slots.length) q('bnSlots').innerHTML = '<div class="bt-empty">Instructor not working this day.</div>';
      else if (slots.length) {
        const label = { booked: 'Booked', mine: 'Has class', unavailable: 'Leave', clash: 'Student busy' };
        q('bnSlots').innerHTML = slots.map((s) => { const iso = new Date(s.slot_start).toISOString(), free = isFree(s) && okStart(iso); return `<button type="button" class="bt-slot ${iso === start ? 'on' : ''}" data-s="${iso}" ${free ? '' : 'disabled'} title="${label[s.status] || ''}">${time(s.slot_start)}</button>`; }).join('');
        q('bnSlots').querySelectorAll('.bt-slot:not(:disabled)').forEach((b) => (b.onclick = () => { start = start === b.dataset.s ? null : b.dataset.s; draw(); }));
      }
      const rep = Number(q('bnRep').value);
      q('bnGo').disabled = !start;
      q('bnGo').textContent = start ? `Book ${sName(sid)} · ${time(start)}${rep > 1 ? ` · ${rep} days` : ''}` : 'Book';
    }
    q('bnGo').onclick = async () => {
      q('bnGo').disabled = true;
      const { data, error } = await c.rpc('booking_create', { p_instructor_id: q('bnIns').value, p_start: start, p_duration_minutes: Number(q('bnDur').value), p_student_id: sid, p_repeat_days: Number(q('bnRep').value), p_enrollment_id: q('bnPkg').value || null, p_note: null });
      if (error) { q('bnOut').innerHTML = `<div class="notice error">${esc(friendly(error))}</div>`; q('bnGo').disabled = false; return; }
      const n = (data?.created || []).length, sk = data?.skipped || [];
      q('bnOut').innerHTML = `<div class="notice success">✅ ${n} class${n === 1 ? '' : 'es'} booked & confirmed.</div>` + (sk.length ? `<div class="bt-skip">Skipped: ${sk.map((s) => `${esc(s.date)} (${esc(s.reason)})`).join('; ')}</div>` : '');
      start = null; window.dispatchEvent(new Event('bt:booked'));
      q('bnStudent').dispatchEvent(new Event('change'));
    };
    fillIns(); draw();
  }

  // =====================================================================
  // PACKAGES (+ enrol)
  // =====================================================================
  const pkEl = panel('packages');
  if (pkEl) {
    pkEl.innerHTML = `<div class="bt-new">
      <div class="bt-col"><div id="pkList"></div></div>
      <div class="bt-col">
        <form id="pkForm" class="bt-box"><h3 id="pkTitle">Add package</h3><input type="hidden" name="pid">
          <label class="bt-field">Name<input name="pname" required maxlength="80" placeholder="Car – Beginner"></label>
          <div class="bt-three"><label class="bt-field">Vehicle<select name="vehicle"><option value="car">Car</option><option value="two_wheeler">Two wheeler</option><option value="heavy">Heavy</option></select></label>
          <label class="bt-field">Hours<input name="hours" type="number" min="1" max="200" required value="20"></label>
          <label class="bt-field">Valid days<input name="days" type="number" min="1" max="730" required value="60"></label></div>
          <div class="bt-two"><label class="bt-field">Fee ₹<input name="fee" type="number" min="0" required value="0"></label><label class="bt-check"><input type="checkbox" name="on" checked> Offered</label></div>
          <div class="bt-row"><button class="admin-btn" type="submit">Save</button><button class="admin-btn secondary" type="button" id="pkClear">Clear</button></div></form>
        <form id="enForm" class="bt-box"><h3>Enrol a student</h3>
          <label class="bt-field">Student${studentPicker('enStudent')}</label>
          <div class="bt-two"><label class="bt-field">Package<select id="enPkg"></select></label><label class="bt-field">Starts<input type="date" id="enStart"></label></div>
          <button class="admin-btn success" type="submit">Enrol</button></form>
      </div></div>`;
    const f = pkEl.querySelector('#pkForm');
    function list() {
      pkEl.querySelector('#pkList').innerHTML = D.pk.length ? D.pk.map((p) => `<button type="button" class="bt-pk" data-id="${p.id}"><span><b>${esc(p.name)}</b><small>${VEH[p.vehicle_type]} · ${p.total_hours} h · ${p.validity_days} days</small></span><span class="bt-pk-fee">${money(p.fee)}${p.active ? '' : '<small>hidden</small>'}</span></button>`).join('') : '<div class="bt-empty">No packages yet.</div>';
      pkEl.querySelectorAll('.bt-pk').forEach((b) => (b.onclick = () => {
        const p = D.pk.find((x) => x.id === b.dataset.id);
        f.pid.value = p.id; f.pname.value = p.name; f.vehicle.value = p.vehicle_type; f.hours.value = p.total_hours; f.days.value = p.validity_days; f.fee.value = p.fee; f.on.checked = p.active;
        pkEl.querySelector('#pkTitle').textContent = 'Edit package';
      }));
      pkEl.querySelector('#enPkg').innerHTML = D.pk.filter((p) => p.active).map((p) => `<option value="${p.id}">${esc(p.name)} · ${money(p.fee)}</option>`).join('');
    }
    pkEl.querySelector('#pkClear').onclick = () => { f.reset(); f.pid.value = ''; pkEl.querySelector('#pkTitle').textContent = 'Add package'; };
    f.onsubmit = async (e) => {
      e.preventDefault();
      const row = { name: f.pname.value.trim(), vehicle_type: f.vehicle.value, total_hours: Number(f.hours.value), validity_days: Number(f.days.value), fee: Number(f.fee.value), active: f.on.checked };
      const { error } = await (f.pid.value ? c.from('course_packages').update(row).eq('id', f.pid.value) : c.from('course_packages').insert(row));
      if (error) { show(friendly(error), 'error'); return; }
      const { data } = await c.from('course_packages').select('*').order('vehicle_type').order('name'); D.pk = data || [];
      pkEl.querySelector('#pkClear').click(); list(); show('Package saved.', 'success');
    };
    pkEl.querySelector('#enStart').value = today();
    pkEl.querySelector('#enForm').onsubmit = async (e) => {
      e.preventDefault();
      const id = D.byLabel.get(pkEl.querySelector('#enStudent').value);
      if (!id) { show('Pick the student from the list.', 'error'); return; }
      const { error } = await c.rpc('booking_enroll_student', { p_student_id: id, p_package_id: pkEl.querySelector('#enPkg').value, p_starts_on: pkEl.querySelector('#enStart').value });
      if (error) { show(friendly(error), 'error'); return; }
      show(`${sName(id)} enrolled. They can book from their app now.`, 'success'); e.target.reset(); pkEl.querySelector('#enStart').value = today();
    };
    list();
  }

  // =====================================================================
  // RULES
  // =====================================================================
  const ruEl = panel('rules');
  if (ruEl) {
    const F = [['hourly_class_fee', 'Fee per hour without package (₹)'], ['min_notice_hours', 'Students book at least … hours ahead'], ['max_advance_days', 'Students book up to … days ahead'], ['cancel_cutoff_hours', 'Students cancel online until … hours before'], ['max_hours_per_day', 'Max hours per student per day']];
    ruEl.innerHTML = `<form class="bt-box bt-rules">${F.map(([k, l]) => `<label class="bt-field">${l}<input name="${k}" type="number" min="0" value="${D.settings[k] ?? ''}"></label>`).join('')}
      <label class="bt-check"><input type="checkbox" name="auto" ${D.settings.student_auto_approve ? 'checked' : ''}> Confirm student bookings automatically</label>
      <button class="admin-btn" type="submit">Save rules</button></form>`;
    ruEl.querySelector('form').onsubmit = async (e) => {
      e.preventDefault(); const f = e.target;
      const row = Object.fromEntries(F.map(([k]) => [k, Number(f[k].value || 0)])); row.student_auto_approve = f.auto.checked;
      const { error } = await c.from('school_settings').update(row).eq('id', 1);
      if (error) { show(friendly(error), 'error'); return; }
      Object.assign(D.settings, row); show('Rules saved.', 'success');
    };
  }

  // =====================================================================
  // INSTRUCTOR HOURS & APP LOGIN
  // =====================================================================
  const inEl = panel('hours');
  if (inEl) {
    let logins = new Map();
    async function loadLogins() {
      const { data, error } = await c.rpc('admin_instructor_logins');
      if (error) show(friendly(error), 'error');
      logins = new Map((data || []).map((l) => [l.instructor_id, l]));
    }
    function loginLine(i) {
      const l = logins.get(i.id);
      if (!l?.has_pin) return '<span class="pill red">No code yet</span>';
      if (l.locked_until && new Date(l.locked_until) > new Date()) return '<span class="pill red">Locked (wrong codes)</span> — set a new code to unlock';
      return `<span class="pill green">Code set</span> ${l.last_login_at ? '· last login ' + fmt(l.last_login_at, { day: 'numeric', month: 'short' }) : '· not logged in yet'}`;
    }
    function draw() {
      inEl.innerHTML = `<p class="bt-hint">Instructor app: <b>${location.origin}/instructor/</b> — instructors choose their name and type their 4-digit code. Codes are hidden once saved; type a new one to change it.</p>
      <div class="bt-ins-grid">${D.ins.map((i) => `<form class="bt-box bt-ins" data-id="${i.id}">
        <div class="bt-ins-head"><h3>${esc(i.name)}</h3><span class="pill ${i.active ? 'green' : 'red'}">${i.active ? 'Active' : 'Off'}</span></div>
        <div class="bt-login">${loginLine(i)}</div>
        <div class="bt-two"><label class="bt-field">New login code<input name="code" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" placeholder="${logins.get(i.id)?.has_pin ? '••••  (keep)' : 'e.g. 1001'}" autocomplete="off"></label>
        <label class="bt-field">Mobile (optional)<input name="phone" type="tel" value="${esc(logins.get(i.id)?.phone || '')}" placeholder="10 digits"></label></div>
        <div class="bt-field">Teaches<div class="bt-chips">${Object.entries(VEH).map(([k, v]) => `<label><input type="checkbox" name="vt" value="${k}" ${(i.vehicle_types || []).includes(k) ? 'checked' : ''}><span>${v}</span></label>`).join('')}</div></div>
        <div class="bt-field">Works<div class="bt-chips">${DOW.map((d, n) => `<label><input type="checkbox" name="wd" value="${n}" ${(i.work_days || []).includes(n) ? 'checked' : ''}><span>${d}</span></label>`).join('')}</div></div>
        <div class="bt-three"><label class="bt-field">From<select name="ws">${hours(hr(i.work_start ?? '08'))}</select></label><label class="bt-field">To<select name="we">${hours(hr(i.work_end ?? '19'))}</select></label>
        <label class="bt-field">Gender<select name="g"><option value="">—</option><option value="male" ${i.gender === 'male' ? 'selected' : ''}>Male</option><option value="female" ${i.gender === 'female' ? 'selected' : ''}>Female</option></select></label></div>
        <button class="admin-btn" type="submit">Save</button></form>`).join('')}</div>`;
      inEl.querySelectorAll('form').forEach((f) => (f.onsubmit = async (e) => {
        e.preventDefault();
        const vt = [...f.querySelectorAll('[name=vt]:checked')].map((x) => x.value), wd = [...f.querySelectorAll('[name=wd]:checked')].map((x) => Number(x.value));
        if (!vt.length) { show('Pick at least one vehicle.', 'error'); return; }
        if (Number(f.we.value) <= Number(f.ws.value)) { show('"To" must be after "From".', 'error'); return; }
        const code = f.code.value.trim(), phone = f.phone.value.trim();
        if (code && !/^\d{4}$/.test(code)) { show('Login code must be 4 digits.', 'error'); return; }
        const p2 = (n) => String(n).padStart(2, '0') + ':00';
        const { error } = await c.from('instructors').update({ vehicle_types: vt, work_days: wd, work_start: p2(f.ws.value), work_end: p2(f.we.value), gender: f.g.value || null }).eq('id', f.dataset.id);
        if (error) { show(friendly(error), 'error'); return; }
        if (code || phone !== (logins.get(f.dataset.id)?.phone || '')) {
          const r = await c.rpc('admin_set_instructor_login', { p_instructor_id: f.dataset.id, p_phone: phone || null, p_pin: code || null });
          if (r.error) { show(friendly(r.error), 'error'); return; }
        }
        const { data } = await c.from('instructors').select('*').order('name'); D.ins = data || [];
        await loadLogins(); draw();
        show(code ? `Saved. New code for ${iName(f.dataset.id)}: ${code}` : 'Saved.', 'success');
      }));
    }
    const hours = (sel) => Array.from({ length: 18 }, (_, k) => k + 5).map((h) => `<option value="${h}" ${h === sel ? 'selected' : ''}>${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}</option>`).join('');
    await loadLogins(); draw();
  }
})();
