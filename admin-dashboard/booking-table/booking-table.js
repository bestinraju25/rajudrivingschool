/* Booking table: one day, instructors down the side, hours across.
   Green = free (click to book), coloured = a class (click to mark attendance or cancel), striped = not working / on leave.
   Booking uses the same booking_create rules as the rest of the site (working hours, leave, clashes, packages). */
(async function () {
  const A = window.RajuAdmin;
  if (!A || !(await A.guard())) return;
  A.bindShell?.();
  const c = A.client, esc = A.esc, $ = (id) => document.getElementById(id);
  const say = (t, k = 'error') => { const m = $('adminMessage'); m.textContent = t; m.className = 'notice ' + (t ? k : ''); };
  const params = new URLSearchParams(location.search);
  const IST = '+05:30';
  const todayStr = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  const addDays = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const at = (d, h) => new Date(`${d}T${String(h).padStart(2, '0')}:00:00${IST}`);
  const hourOf = (iso) => { const x = new Date(new Date(iso).getTime() + 5.5 * 3600e3); return x.getUTCHours() + x.getUTCMinutes() / 60; };
  const label = (h) => `${((h + 11) % 12) + 1} ${h < 12 ? 'AM' : 'PM'}`;
  const toMin = (t) => { const [h, m] = String(t || '0:0').split(':').map(Number); return h * 60 + (m || 0); };
  const LIVE = ['pending_payment', 'payment_recorded', 'approved', 'completed'];

  let day = /^\d{4}-\d{2}-\d{2}$/.test(params.get('date') || '') ? params.get('date') : todayStr();
  let students = [], forStudent = null;

  const prof = await c.from('student_profiles').select('id,full_name,phone,email').order('full_name');
  if (prof.error) return say(prof.error.message);
  students = prof.data || [];
  if (params.get('student')) forStudent = students.find((s) => s.id === params.get('student')) || null;

  function showFor() {
    const box = $('btFor');
    if (!forStudent) { box.hidden = true; return; }
    box.hidden = false;
    box.innerHTML = `<span>Booking for ${esc(forStudent.full_name)} — click a free green box. Change the day above to book other days.</span>
      <span style="display:flex;gap:8px"><a class="admin-btn secondary" href="../students/student.html?id=${encodeURIComponent(forStudent.id)}">Done</a></span>`;
  }

  async function load() {
    $('btDate').value = day;
    $('btToday').className = 'admin-btn' + (day === todayStr() ? '' : ' secondary');
    const d0 = at(day, 0), d1 = new Date(d0.getTime() + 864e5);
    $('btTitle').textContent = d0.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' }) + (day === todayStr() ? ' · today' : '');
    const [ins, bk, un] = await Promise.all([
      c.from('instructors').select('id,name,active,work_days,work_start,work_end').eq('active', true).order('name'),
      c.from('bookings').select('id,student_id,requested_start,requested_end,status,attendance,assigned_instructor_id,admin_note').gte('requested_start', d0.toISOString()).lt('requested_start', d1.toISOString()).in('status', LIVE),
      c.from('instructor_unavailability').select('instructor_id,start_at,end_at').lt('start_at', d1.toISOString()).gt('end_at', d0.toISOString()),
    ]);
    for (const x of [ins, bk, un]) if (x.error) return say(x.error.message);
    draw(ins.data || [], bk.data || [], un.data || []);
  }

  function draw(instructors, bookings, leave) {
    const t = $('btTable');
    if (!instructors.length) { t.innerHTML = '<tbody><tr><td style="padding:20px">Add instructors first (Instructors page).</td></tr></tbody>'; return; }
    const dow = new Date(day + 'T00:00:00Z').getUTCDay();
    let first = Math.min(...instructors.map((i) => Math.floor(toMin(i.work_start) / 60)));
    let last = Math.max(...instructors.map((i) => Math.ceil(toMin(i.work_end) / 60)));
    for (const b of bookings) { first = Math.min(first, Math.floor(hourOf(b.requested_start))); last = Math.max(last, Math.ceil(hourOf(b.requested_end) || 24)); }
    const hours = []; for (let h = first; h < last; h++) hours.push(h);
    const nowH = day === todayStr() ? hourOf(new Date().toISOString()) : day < todayStr() ? 99 : -1;
    const name = (id) => students.find((s) => s.id === id)?.full_name || 'Student';

    let html = '<thead><tr><th class="who">Instructor</th>' + hours.map((h) => `<th class="${nowH >= h && nowH < h + 1 ? 'now' : ''}">${label(h)}</th>`).join('') + '</tr></thead><tbody>';
    for (const i of instructors) {
      const mine = bookings.filter((b) => b.assigned_instructor_id === i.id);
      const works = (i.work_days || []).includes(dow);
      html += `<tr><th class="who">${esc(i.name)}<small>${works ? (mine.length ? mine.length + (mine.length === 1 ? ' class' : ' classes') : 'Free all day') : 'Not working today'}</small></th>`;
      for (let k = 0; k < hours.length; k++) {
        const h = hours[k];
        const b = mine.find((x) => Math.floor(hourOf(x.requested_start)) === h);
        if (b) {
          const span = Math.max(1, Math.min(hours.length - k, Math.ceil(hourOf(b.requested_end) - h)));
          const kind = b.status === 'completed' ? (b.attendance === 'absent' ? 'absent' : 'done') : b.status === 'approved' ? 'booked' : 'pending';
          const st = new Date(b.requested_start).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
          html += `<td colspan="${span}"><button type="button" class="bt-cell class ${kind}" data-b="${b.id}"><b>${b.status === 'completed' && b.attendance !== 'absent' ? '✓ ' : ''}${esc(name(b.student_id))}</b><small>${st}${kind === 'pending' ? ' · waiting for payment' : kind === 'absent' ? ' · did not come' : ''}</small></button></td>`;
          k += span - 1; continue;
        }
        if (mine.some((x) => hourOf(x.requested_start) < h + 1 && hourOf(x.requested_end) > h)) { html += '<td></td>'; continue; }
        const s = at(day, h), e = new Date(s.getTime() + 3600e3);
        const onLeave = leave.some((u) => u.instructor_id === i.id && new Date(u.start_at) < e && new Date(u.end_at) > s);
        const inHours = works && h * 60 >= toMin(i.work_start) && (h + 1) * 60 <= toMin(i.work_end);
        if (!inHours || onLeave) { html += `<td><span class="bt-cell off" title="${onLeave ? 'On leave' : 'Not working'}"></span></td>`; continue; }
        const past = s.getTime() <= Date.now();
        html += `<td><button type="button" class="bt-cell ${past ? 'past' : 'free'}" data-i="${i.id}" data-h="${h}" title="${esc(i.name)} · ${label(h)}${past ? ' · already passed' : ' · free'}"></button></td>`;
      }
      html += '</tr>';
    }
    t.innerHTML = html + '</tbody>';
    t.querySelectorAll('[data-b]').forEach((el) => (el.onclick = () => openClass(bookings.find((b) => b.id === el.dataset.b), instructors)));
    t.querySelectorAll('.bt-cell.free').forEach((el) => (el.onclick = () => openBook(instructors.find((i) => i.id === el.dataset.i), Number(el.dataset.h))));
    t.querySelectorAll('.bt-cell.past').forEach((el) => (el.onclick = () => say('That time has already passed. Pick a later hour or another day.', 'error')));
  }

  // ---------- modal ----------
  const modal = $('btModal');
  const close = () => modal.classList.remove('open');
  $('btClose').onclick = close;
  modal.onclick = (e) => { if (e.target === modal) close(); };
  function open(title, html) { $('btModalTitle').textContent = title; $('btModalBody').innerHTML = html; modal.classList.add('open'); }
  function pick(box, values, initial, onPick) {
    box.innerHTML = values.map(([v, t]) => `<button type="button" data-v="${v}" class="${v === initial ? 'on' : ''}">${t}</button>`).join('');
    box.querySelectorAll('button').forEach((b) => (b.onclick = () => { box.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); onPick(b.dataset.v); }));
    onPick(initial);
  }

  function openBook(ins, h) {
    let chosen = forStudent, dur = '60', rep = '1';
    open('Book a class', `<form class="bt-form" id="bf">
      <p style="margin:0 0 14px;font-weight:800">${esc(ins.name)} · ${new Date(day + 'T00:00:00Z').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })} · ${label(h)}</p>
      <label>Student<input id="bfFind" placeholder="Type a name or mobile number" autocomplete="off" value="${chosen ? esc(chosen.full_name) : ''}"></label>
      <div class="bt-results" id="bfList" hidden></div>
      <label>How long<div class="bt-pick" id="bfDur"></div></label>
      <label>Repeat<div class="bt-pick" id="bfRep"></div></label>
      <label>Note (if you want)<input id="bfNote" autocomplete="off"></label>
      <p class="bt-msg" id="bfMsg" hidden></p>
      <div class="bt-actions"><button class="admin-btn" type="submit">Book</button></div></form>`);
    pick($('bfDur'), [['60', '1 hour'], ['120', '2 hours']], dur, (v) => (dur = v));
    pick($('bfRep'), [['1', 'Only this day'], ['5', 'Next 5 days'], ['10', 'Next 10 days'], ['20', 'Next 20 days'], ['30', 'Next 30 days']], rep, (v) => (rep = v));
    const find = $('bfFind'), list = $('bfList'), msg = (t, k = 'error') => { const m = $('bfMsg'); m.textContent = t; m.className = 'bt-msg ' + k; m.hidden = !t; };
    const fill = () => {
      const q = find.value.trim().toLowerCase(), qd = q.replace(/\D/g, '');
      if (chosen && find.value === chosen.full_name) { list.hidden = true; return; }
      chosen = null;
      const hits = students.filter((s) => !q || s.full_name?.toLowerCase().includes(q) || (qd.length >= 3 && String(s.phone || '').replace(/\D/g, '').includes(qd))).slice(0, 8);
      list.innerHTML = hits.map((s) => `<button type="button" data-id="${s.id}"><b>${esc(s.full_name)}</b> <small>${esc(s.phone || '')}</small></button>`).join('') || '<p style="padding:10px;margin:0;color:#64758b">No student found. Add the student first on the Students page.</p>';
      list.hidden = false;
      list.querySelectorAll('[data-id]').forEach((b) => (b.onclick = () => { chosen = students.find((s) => s.id === b.dataset.id); find.value = chosen.full_name; list.hidden = true; msg(''); }));
    };
    find.oninput = fill; find.onfocus = () => { if (!chosen) fill(); };
    if (!chosen) find.focus();
    $('bf').onsubmit = async (e) => {
      e.preventDefault();
      if (!chosen) return msg('Choose the student from the list.');
      const btn = e.target.querySelector('[type=submit]'); btn.disabled = true; msg('Booking…', 'ok');
      const { data, error } = await c.rpc('booking_create', { p_instructor_id: ins.id, p_start: at(day, h).toISOString(), p_duration_minutes: Number(dur), p_student_id: chosen.id, p_repeat_days: Number(rep), p_enrollment_id: null, p_note: $('bfNote').value.trim() || null });
      btn.disabled = false;
      if (error) return msg(error.message.replace(/^.*?:\s*/, ''));
      const made = (data?.created || []).length, skipped = data?.skipped || [];
      if (!made) return msg('Not booked: ' + (skipped.map((s) => `${s.date} – ${s.reason}`).join('; ') || 'please try another time.'));
      if (skipped.length) { msg(`Booked ${made} day${made === 1 ? '' : 's'}. Not booked: ` + skipped.map((s) => `${s.date} – ${s.reason}`).join('; '), 'ok'); load(); return; }
      close(); say(`✓ ${chosen.full_name} booked with ${ins.name} at ${label(h)}${made > 1 ? ` for ${made} days` : ''}.`, 'success'); load();
    };
  }

  function openClass(b, instructors) {
    const s = students.find((x) => x.id === b.student_id) || { full_name: 'Student' };
    const ins = instructors.find((i) => i.id === b.assigned_instructor_id);
    const time = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
    const canMark = day <= todayStr();
    const state = b.status === 'completed' ? (b.attendance === 'absent' ? 'Did not come' : 'Came — class done') : b.status === 'approved' ? 'Booked' : 'Waiting for payment';
    open(s.full_name, `<p style="margin:0 0 6px;font-weight:800">${time(b.requested_start)} – ${time(b.requested_end)} · ${esc(ins?.name || '')}</p>
      <p style="margin:0 0 6px;color:#4d6075">${esc(s.phone || '')}</p><p style="margin:0 0 6px"><span class="pill">${state}</span></p>
      ${b.admin_note ? `<p style="color:#4d6075">${esc(b.admin_note)}</p>` : ''}
      <p class="bt-msg" id="cmMsg" hidden></p>
      <div class="bt-actions">
        ${canMark && b.attendance !== 'present' ? '<button class="admin-btn ok" id="cmCame" type="button">✓ Came — class done</button>' : ''}
        ${canMark && b.attendance !== 'absent' ? '<button class="admin-btn secondary" id="cmAbsent" type="button">Did not come</button>' : ''}
        <a class="admin-btn secondary" href="../students/student.html?id=${encodeURIComponent(b.student_id)}">Open student</a>
        ${b.status !== 'completed' ? '<button class="admin-btn danger" id="cmCancel" type="button">Cancel this booking</button>' : ''}
      </div>`);
    const msg = (t) => { const m = $('cmMsg'); m.textContent = t; m.className = 'bt-msg error'; m.hidden = !t; };
    const mark = async (att) => {
      const { error } = await c.rpc('booking_mark_attendance', { p_booking_id: b.id, p_attendance: att, p_ratings: null, p_note: null });
      if (error) return msg(error.message);
      close(); say(att === 'present' ? `✓ ${s.full_name}: class done.` : `${s.full_name}: marked as did not come.`, 'success'); load();
    };
    if ($('cmCame')) $('cmCame').onclick = () => mark('present');
    if ($('cmAbsent')) $('cmAbsent').onclick = () => mark('absent');
    if ($('cmCancel')) $('cmCancel').onclick = async () => {
      const why = prompt(`Cancel ${s.full_name}'s class at ${time(b.requested_start)}? You can type a reason (optional):`, '');
      if (why === null) return;
      const { error } = await c.rpc('booking_cancel', { p_booking_id: b.id, p_reason: why || null });
      if (error) return msg(error.message);
      close(); say('Booking cancelled.', 'success'); load();
    };
  }

  $('btPrev').onclick = () => { say(''); day = addDays(day, -1); load(); };
  $('btNext').onclick = () => { say(''); day = addDays(day, 1); load(); };
  $('btToday').onclick = () => { say(''); day = todayStr(); load(); };
  $('btDate').onchange = () => { if ($('btDate').value) { day = $('btDate').value; load(); } };
  showFor();
  load();
})();
