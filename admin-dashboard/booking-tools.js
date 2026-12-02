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
      window.dispatchEvent(new CustomEvent('bt:tab', { detail: name }));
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
  const labelOf = (id) => [...D.byLabel].find(([, v]) => v === id)?.[0] || '';

  // ---------- small shared dialog ----------
  let dlg = null;
  function dialog(title, sub, body) {
    closeDialog();
    dlg = document.createElement('div'); dlg.className = 'bt-modal';
    dlg.innerHTML = `<div class="bt-modal-bg" data-x></div><div class="bt-modal-box"><div class="bt-modal-head"><div><h2>${title}</h2><p>${sub || ''}</p></div><button type="button" class="bt-x" data-x>×</button></div>${body}</div>`;
    document.body.appendChild(dlg);
    dlg.querySelectorAll('[data-x]').forEach((x) => (x.onclick = closeDialog));
    return dlg.querySelector('.bt-modal-box');
  }
  function closeDialog() { if (dlg) { dlg.remove(); dlg = null; } }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDialog(); });

  // Full-day leave from date A to date B (inclusive). Returns an error message or ''.
  async function addLeave(insId, fromDay, toDay, reason) {
    if (toDay < fromDay) return 'The "to" date must be on or after the "from" date.';
    const { error } = await c.from('instructor_unavailability').insert({ instructor_id: insId, start_at: ist(fromDay), end_at: ist(addDays(toDay, 1)), reason: (reason || '').trim() || 'Leave', created_by: auth.session.user.id });
    return error ? friendly(error) : '';
  }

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
      <p class="bt-hint">Tap a class to mark attendance and rate skills. Instructors can also do this from their app at <b>/instructors/</b>.</p>`;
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
      let h = `<div class="bt-grid" style="grid-template-columns:58px repeat(${ins.length},minmax(130px,1fr))"><div class="bt-gh"></div>${ins.map((i) => { const off = leaves.some((l) => l.instructor_id === i.id && new Date(l.start_at) <= new Date(ist(day, hr(i.work_start))) && new Date(l.end_at) >= new Date(ist(day, hr(i.work_end)))); return `<div class="bt-gh"><button type="button" class="bt-gh-btn" data-ins="${i.id}" title="Leave for ${esc(i.name)}">${esc(i.name)}<small class="${off ? 'off' : ''}">${off ? 'On leave' : 'Working ▾'}</small></button></div>`; }).join('')}`;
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
          } else if (lv) h += `<div class="bt-leave"><button type="button" class="bt-lv" data-ins="${i.id}">Leave${lv.reason ? ' · ' + esc(lv.reason) : ''}</button></div>`;
          else h += on ? `<div><button type="button" class="bt-free" data-ins="${i.id}" data-h="${x}" title="Book ${esc(i.name)} at ${x % 12 || 12}${x < 12 ? 'am' : 'pm'}">＋</button></div>` : '<div class="bt-off"></div>';
        }
      }
      dayEl.querySelector('#btGrid').innerHTML = h + '</div>';
      dayEl.querySelectorAll('.bt-cls').forEach((b) => (b.onclick = () => openMark(rows.find((r) => r.id === b.dataset.id))));
      dayEl.querySelectorAll('.bt-free').forEach((b) => (b.onclick = () => quickBook(b.dataset.ins, Number(b.dataset.h))));
      dayEl.querySelectorAll('.bt-gh-btn,.bt-lv').forEach((b) => (b.onclick = () => leaveDialog(b.dataset.ins, leaves)));
    }

    // ---- quick book from an empty cell ----
    function quickBook(insId, hour) {
      const box = dialog(`Book ${esc(iName(insId))}`, `${fmt(ist(day, hour), { weekday: 'short', day: 'numeric', month: 'short' })} · ${hour % 12 || 12} ${hour < 12 ? 'AM' : 'PM'}`, `
        <label class="bt-field">Student${studentPicker('qbStudent')}</label>
        <div id="qbInfo" class="bt-info" hidden></div>
        <div class="bt-two"><label class="bt-field">Length<select id="qbDur"><option value="60">1 hour</option><option value="120">2 hours</option></select></label>
        <label class="bt-field">Package<select id="qbPkg"><option value="">No package</option></select></label></div>
        <div class="bt-row"><button class="admin-btn" id="qbGo" type="button">Book &amp; confirm</button></div>`);
      let sid = null;
      box.querySelector('#qbStudent').onchange = async () => {
        sid = D.byLabel.get(box.querySelector('#qbStudent').value) || null;
        const info = box.querySelector('#qbInfo'), sel = box.querySelector('#qbPkg');
        if (!sid) { info.hidden = true; sel.innerHTML = '<option value="">No package</option>'; return; }
        const { data } = await c.rpc('booking_enrollment_usage', { p_student_id: sid });
        const enr = (data || []).filter((e) => e.status === 'active' && e.expires_on >= today());
        sel.innerHTML = enr.map((e) => `<option value="${e.id}">${esc(e.package_name)} (${e.hours_left} h left)</option>`).join('') + '<option value="">No package</option>';
        info.innerHTML = enr.length ? enr.map((e) => `<b>${esc(e.package_name)}</b>: ${e.hours_left} of ${e.total_hours} h left`).join('<br>') : 'No package (pay per class)'; info.hidden = false;
      };
      box.querySelector('#qbGo').onclick = async () => {
        if (!sid) { show('Pick a student from the list.', 'error'); return; }
        const { error } = await c.rpc('booking_create', { p_instructor_id: insId, p_start: ist(day, hour), p_duration_minutes: Number(box.querySelector('#qbDur').value), p_student_id: sid, p_repeat_days: 1, p_enrollment_id: box.querySelector('#qbPkg').value || null, p_note: null });
        if (error) { show(friendly(error), 'error'); return; }
        closeDialog(); show(`Booked ${sName(sid)} with ${iName(insId)}.`, 'success'); load();
      };
    }

    // ---- leave for one instructor on this day ----
    function leaveDialog(insId, leaves) {
      const mine = leaves.filter((l) => l.instructor_id === insId);
      const classes = rows.filter((r) => r.assigned_instructor_id === insId && r.status !== 'completed').length;
      const box = dialog(`${esc(iName(insId))} · ${fmt(ist(day), { weekday: 'long', day: 'numeric', month: 'short' })}`, classes ? `⚠ ${classes} class${classes > 1 ? 'es' : ''} booked this day. Open each class to move it to another instructor or cancel it.` : 'No classes booked this day.', `
        ${mine.length ? `<div class="bt-field">Leave on this day</div>${mine.map((l) => `<div class="bt-lvrow"><span>${fmt(l.start_at, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })} → ${fmt(l.end_at, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}${l.reason ? ' · ' + esc(l.reason) : ''}</span><button type="button" class="admin-btn secondary" data-rm="${l.id}">Remove</button></div>`).join('')}` : ''}
        <label class="bt-field">Reason<input id="lvReason" placeholder="Leave / sick / vehicle service" maxlength="120"></label>
        <div class="bt-row"><button class="admin-btn danger" type="button" id="lvDay">Leave whole day</button></div>`);
      box.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = async () => {
        const { error } = await c.from('instructor_unavailability').delete().eq('id', b.dataset.rm);
        if (error) { show(friendly(error), 'error'); return; }
        closeDialog(); show('Leave removed.', 'success'); load();
      }));
      box.querySelector('#lvDay').onclick = async () => {
        const err = await addLeave(insId, day, day, box.querySelector('#lvReason').value);
        if (err) { show(err, 'error'); return; }
        closeDialog(); show(`${iName(insId)} marked on leave. Students cannot book them that day.`, 'success'); load();
      };
    }

    // attendance modal
    const modal = document.createElement('div');
    modal.className = 'bt-modal'; modal.hidden = true;
    modal.innerHTML = `<div class="bt-modal-bg" data-x></div><form class="bt-modal-box">
      <div class="bt-modal-head"><div><h2 id="btmName"></h2><p id="btmInfo"></p></div><button type="button" class="bt-x" data-x>×</button></div>
      <div class="bt-att"><label><input type="radio" name="att" value="present" checked><span>✅ Present</span></label><label><input type="radio" name="att" value="absent"><span>❌ Absent</span></label></div>
      <div class="bt-rate" id="btmRate"></div>
      <label class="bt-field">Note for student<textarea name="note" rows="2" maxlength="500"></textarea></label>
      <div class="bt-row"><button class="admin-btn success" type="submit">Save</button><button class="admin-btn secondary" type="button" id="btmCancel">Cancel class</button></div>
      <div class="bt-move" id="btmMove"><span>Move to</span><select id="btmIns"></select><button class="admin-btn secondary" type="button" id="btmMoveGo">Move</button></div></form>`;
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
      modal.querySelector('#btmMove').hidden = b.status === 'completed';
      modal.querySelector('#btmIns').innerHTML = activeIns().filter((i) => i.id !== b.assigned_instructor_id).map((i) => `<option value="${i.id}">${esc(i.name)}</option>`).join('');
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
    modal.querySelector('#btmMoveGo').onclick = async () => {
      const to = modal.querySelector('#btmIns').value;
      const { error } = await c.from('bookings').update({ assigned_instructor_id: to, updated_at: new Date().toISOString() }).eq('id', cur.id);
      if (error) { show(/exclusion|overlap/i.test(error.message) ? `${iName(to)} already has a class at that time.` : friendly(error), 'error'); return; }
      modal.hidden = true; show(`Class moved to ${iName(to)}.`, 'success'); load();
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
      inEl.innerHTML = `<p class="bt-hint">Instructor app: <b>${location.origin}/instructors/</b> — instructors choose their name and type their 4-digit code. Codes are hidden once saved; type a new one to change it.</p>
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
  const ymdIst = (iso, shiftMs = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(new Date(iso).getTime() + shiftMs));

  // =====================================================================
  // STUDENTS — search, package/hours, next class, Book / Enrol
  // =====================================================================
  const stEl = panel('students');
  if (stEl) {
    let filter = 'all', search = '', enr = [], bk = [], extra = new Map();
    const photos = new Map();
    stEl.innerHTML = `<div class="bt-bar"><input id="stSearch" class="bt-search" placeholder="Search name or phone…" autocomplete="off">
      <div class="bt-chipset">${[['all', 'All'], ['pkg', 'With package'], ['nopkg', 'No package'], ['upcoming', 'Has class booked']].map(([k, v]) => `<button type="button" data-f="${k}" class="${k === 'all' ? 'on' : ''}">${v}</button>`).join('')}</div>
      <span class="bt-sub" id="stCount"></span></div><div id="stList" class="bt-stlist"><div class="bt-empty">Loading…</div></div>`;
    stEl.querySelector('#stSearch').oninput = (e) => { search = e.target.value.trim().toLowerCase(); draw(); };
    stEl.querySelectorAll('[data-f]').forEach((b) => (b.onclick = () => { filter = b.dataset.f; stEl.querySelectorAll('[data-f]').forEach((x) => x.classList.toggle('on', x === b)); draw(); }));

    async function loadSt() {
      const [e, b, p] = await Promise.all([
        c.from('student_enrollments').select('id,student_id,package_name,vehicle_type,total_hours,expires_on,status').eq('status', 'active'),
        c.from('bookings').select('student_id,enrollment_id,duration_minutes,status,requested_start,assigned_instructor_id').in('status', LIVE),
        c.from('student_profiles').select('id,applying_for,total_course_fee'),
      ]);
      const err = [e, b, p].find((r) => r.error); if (err) { stEl.querySelector('#stList').innerHTML = `<div class="bt-empty">${esc(friendly(err.error))}</div>`; return; }
      enr = (e.data || []).filter((x) => x.expires_on >= today()); bk = b.data || []; extra = new Map((p.data || []).map((x) => [x.id, x]));
      draw();
    }
    const usedHours = (enrId) => bk.filter((x) => x.enrollment_id === enrId).reduce((n, x) => n + x.duration_minutes / 60, 0);
    const nextClass = (sid) => bk.filter((x) => x.student_id === sid && x.status !== 'completed' && new Date(x.requested_start) > new Date()).sort((a, b) => (a.requested_start > b.requested_start ? 1 : -1))[0];
    async function draw() {
      let list = D.students.filter((s) => !search || `${s.full_name} ${s.phone} ${s.email}`.toLowerCase().includes(search));
      if (filter === 'pkg') list = list.filter((s) => enr.some((e) => e.student_id === s.id));
      if (filter === 'nopkg') list = list.filter((s) => !enr.some((e) => e.student_id === s.id));
      if (filter === 'upcoming') list = list.filter((s) => nextClass(s.id));
      stEl.querySelector('#stCount').textContent = `${list.length} student${list.length === 1 ? '' : 's'}`;
      const shown = list.slice(0, 60);
      const need = shown.map((s) => s.id).filter((id) => !photos.has(id));
      if (need.length) {
        const { data } = await c.from('student_profiles').select('id,photo_data').in('id', need);
        need.forEach((id) => photos.set(id, null)); (data || []).forEach((x) => photos.set(x.id, x.photo_data));
      }
      stEl.querySelector('#stList').innerHTML = shown.length ? shown.map((s) => {
        const pk = enr.filter((e) => e.student_id === s.id), nx = nextClass(s.id), ph = photos.get(s.id);
        return `<div class="bt-st">
          ${ph ? `<img class="bt-st-ph" src="${esc(ph)}" alt="">` : `<span class="bt-st-ph">${esc((s.full_name || '?').trim().charAt(0).toUpperCase())}</span>`}
          <div class="bt-st-main"><b>${esc(s.full_name || 'Student')}</b><small>${esc(s.phone || s.email || '')}${extra.get(s.id)?.applying_for ? ' · ' + esc(extra.get(s.id).applying_for) : ''}</small>
            <div class="bt-st-tags">${pk.length ? pk.map((e) => `<span class="pill ${e.total_hours - usedHours(e.id) > 0 ? 'green' : 'red'}">${esc(e.package_name)} · ${Math.max(0, e.total_hours - usedHours(e.id))} h left</span>`).join('') : '<span class="pill amber">No package</span>'}
            ${nx ? `<span class="pill">Next: ${fmt(nx.requested_start, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })} · ${esc(iName(nx.assigned_instructor_id))}</span>` : ''}</div></div>
          <div class="bt-st-act"><button type="button" class="admin-btn" data-book="${s.id}">Book</button><button type="button" class="admin-btn secondary" data-enrol="${s.id}">Enrol</button><a class="admin-btn secondary" href="/admin-dashboard/students/student.html?id=${encodeURIComponent(s.id)}">Open</a></div></div>`;
      }).join('') + (list.length > 60 ? `<div class="bt-empty">Showing 60 of ${list.length}. Search to narrow down.</div>` : '') : '<div class="bt-empty">No students match.</div>';
      stEl.querySelectorAll('[data-book]').forEach((b) => (b.onclick = () => { document.querySelector('.bt-tabs [data-open="new"]')?.click(); window.dispatchEvent(new CustomEvent('bt:book-student', { detail: b.dataset.book })); }));
      stEl.querySelectorAll('[data-enrol]').forEach((b) => (b.onclick = () => enrolDialog(b.dataset.enrol)));
    }
    function enrolDialog(sid) {
      const box = dialog(`Enrol ${esc(sName(sid))}`, 'The package fee is added to the student’s course fee.', `
        <label class="bt-field">Package<select id="edPkg">${D.pk.filter((p) => p.active).map((p) => `<option value="${p.id}">${esc(p.name)} · ${p.total_hours} h · ${money(p.fee)}</option>`).join('')}</select></label>
        <label class="bt-field">Starts on<input type="date" id="edStart" value="${today()}"></label>
        <div class="bt-row"><button class="admin-btn success" type="button" id="edGo">Enrol</button></div>`);
      box.querySelector('#edGo').onclick = async () => {
        const { error } = await c.rpc('booking_enroll_student', { p_student_id: sid, p_package_id: box.querySelector('#edPkg').value, p_starts_on: box.querySelector('#edStart').value });
        if (error) { show(friendly(error), 'error'); return; }
        closeDialog(); show(`${sName(sid)} enrolled.`, 'success'); loadSt();
      };
    }
    window.addEventListener('bt:booked', loadSt);
    window.addEventListener('bt:tab', (e) => { if (e.detail === 'students') loadSt(); });
    loadSt();
  }

  // NEW BOOKING can be opened pre-filled from the Students tab
  if (newEl) window.addEventListener('bt:book-student', (e) => {
    const input = newEl.querySelector('#bnStudent'); if (!input) return;
    input.value = labelOf(e.detail); input.dispatchEvent(new Event('change'));
  });

  // =====================================================================
  // INSTRUCTORS — status today, leave, active on/off
  // =====================================================================
  const tmEl = panel('team');
  if (tmEl) {
    async function loadTeam() {
      const from = ist(today()), to = ist(addDays(today(), 60));
      const [u, b] = await Promise.all([
        c.from('instructor_unavailability').select('*').gt('end_at', new Date().toISOString()).lt('start_at', to).order('start_at'),
        c.from('bookings').select('assigned_instructor_id,requested_start,status').gte('requested_start', from).lt('requested_start', ist(addDays(today(), 1))).in('status', LIVE),
      ]);
      if (u.error || b.error) { tmEl.innerHTML = `<div class="bt-empty">${esc(friendly(u.error || b.error))}</div>`; return; }
      const leaves = u.data || [], todays = b.data || [], now = Date.now(), wd = dow(today());
      tmEl.innerHTML = `<div class="bt-team">${D.ins.map((i) => {
        const lv = leaves.filter((l) => l.instructor_id === i.id);
        const offNow = lv.some((l) => new Date(l.start_at).getTime() <= now && new Date(l.end_at).getTime() > now);
        const state = !i.active ? ['red', 'Inactive'] : offNow ? ['red', 'On leave now'] : !(i.work_days || []).includes(wd) ? ['amber', 'Day off today'] : ['green', 'Working today'];
        const n = todays.filter((x) => x.assigned_instructor_id === i.id).length;
        return `<div class="bt-box bt-tm" data-id="${i.id}">
          <div class="bt-ins-head"><h3>${esc(i.name)}</h3><span class="pill ${state[0]}">${state[1]}</span></div>
          <small class="bt-sub">${n} class${n === 1 ? '' : 'es'} today · works ${hr(i.work_start) % 12 || 12}${hr(i.work_start) < 12 ? 'am' : 'pm'}–${hr(i.work_end) % 12 || 12}${hr(i.work_end) < 12 ? 'am' : 'pm'}</small>
          <div class="bt-row"><button type="button" class="admin-btn secondary" data-lv="0">Leave today</button><button type="button" class="admin-btn secondary" data-lv="1">Leave tomorrow</button><button type="button" class="admin-btn secondary" data-lvr>Leave dates…</button></div>
          ${lv.length ? `<div class="bt-lvlist">${lv.map((l) => `<div class="bt-lvrow"><span>🌴 ${fmt(l.start_at, { day: 'numeric', month: 'short' })}${ymdIst(l.end_at, -1) !== ymdIst(l.start_at) ? ' → ' + fmt(new Date(new Date(l.end_at).getTime() - 1).toISOString(), { day: 'numeric', month: 'short' }) : ''}${l.reason ? ' · ' + esc(l.reason) : ''}</span><button type="button" class="admin-btn secondary" data-rm="${l.id}">Remove</button></div>`).join('')}</div>` : '<small class="bt-sub">No leave planned.</small>'}
          <label class="bt-check"><input type="checkbox" data-active ${i.active ? 'checked' : ''}> Active (students can book)</label>
        </div>`;
      }).join('')}</div>`;
      tmEl.querySelectorAll('.bt-tm').forEach((card) => {
        const id = card.dataset.id;
        card.querySelectorAll('[data-lv]').forEach((b) => (b.onclick = async () => {
          const d = addDays(today(), Number(b.dataset.lv));
          const err = await addLeave(id, d, d, 'Leave'); if (err) { show(err, 'error'); return; }
          show(`${iName(id)} on leave ${b.dataset.lv === '0' ? 'today' : 'tomorrow'}. Students cannot book them.`, 'success'); after();
        }));
        card.querySelector('[data-lvr]').onclick = () => {
          const box = dialog(`Leave for ${esc(iName(id))}`, 'Whole days, from and to are included.', `
            <div class="bt-two"><label class="bt-field">From<input type="date" id="lrFrom" value="${today()}"></label><label class="bt-field">To<input type="date" id="lrTo" value="${today()}"></label></div>
            <label class="bt-field">Reason<input id="lrWhy" placeholder="Leave / sick / training" maxlength="120"></label>
            <div class="bt-row"><button class="admin-btn danger" type="button" id="lrGo">Save leave</button></div>`);
          box.querySelector('#lrGo').onclick = async () => {
            const err = await addLeave(id, box.querySelector('#lrFrom').value, box.querySelector('#lrTo').value, box.querySelector('#lrWhy').value);
            if (err) { show(err, 'error'); return; }
            closeDialog(); show('Leave saved.', 'success'); after();
          };
        };
        card.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = async () => {
          const { error } = await c.from('instructor_unavailability').delete().eq('id', b.dataset.rm);
          if (error) { show(friendly(error), 'error'); return; }
          show('Leave removed.', 'success'); after();
        }));
        card.querySelector('[data-active]').onchange = async (e) => {
          const { error } = await c.from('instructors').update({ active: e.target.checked }).eq('id', id);
          if (error) { show(friendly(error), 'error'); e.target.checked = !e.target.checked; return; }
          const r = await c.from('instructors').select('*').order('name'); D.ins = r.data || D.ins;
          show(`${iName(id)} is now ${e.target.checked ? 'active' : 'inactive'}.`, 'success'); after();
        };
      });
    }
    function after() { loadTeam(); window.dispatchEvent(new Event('bt:booked')); }
    window.addEventListener('bt:tab', (e) => { if (e.detail === 'instructors') loadTeam(); });
    loadTeam();
  }

})();
