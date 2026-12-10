/* Admin: add a student who has no email, the school's student login code, and resetting a student's own code.
   Students log in at /students/ with their mobile number + the school code (1969 unless changed here). */
(async function () {
  const A = window.RajuAdmin;
  if (!A || !(await A.guard())) return;
  const c = A.client, esc = A.esc, $ = (id) => document.getElementById(id);
  const onProfile = /student\.html$/.test(location.pathname);
  const studentId = new URLSearchParams(location.search).get('id');

  const css = document.createElement('style');
  css.textContent = `.sl-card{padding:16px 18px;margin:0 0 16px;display:flex;gap:12px;align-items:center;flex-wrap:wrap;justify-content:space-between}
  .sl-card b{font-size:1rem}.sl-card small{display:block;color:#64758b;margin-top:2px}
  .sl-form input,.sl-form select,.sl-form textarea{width:100%;padding:11px 12px;border:1px solid #cfd9e5;border-radius:11px;font:inherit;margin-top:5px;box-sizing:border-box}
  .sl-form label{display:block}.sl-form .wide{grid-column:1/-1}.sl-msg{margin:12px 0 0;font-weight:700}.sl-msg.error{color:#b4232f}.sl-msg.ok{color:#0b7f56}`;
  document.head.appendChild(css);

  function modal(title, body, onSubmit, submitText) {
    const wrap = document.createElement('div');
    wrap.className = 'modal-backdrop open';
    wrap.innerHTML = `<div class="modal"><div class="modal-head"><h2 style="margin:0">${esc(title)}</h2><button class="modal-close" type="button" aria-label="Close">×</button></div>
      <form class="modal-body sl-form">${body}<p class="sl-msg" hidden></p><div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px">
      <button type="button" class="admin-btn secondary" data-cancel>Cancel</button><button type="submit" class="admin-btn">${esc(submitText)}</button></div></form></div>`;
    document.body.appendChild(wrap);
    const close = () => wrap.remove();
    wrap.querySelector('.modal-close').onclick = close; wrap.querySelector('[data-cancel]').onclick = close;
    wrap.onclick = (e) => { if (e.target === wrap) close(); };
    const form = wrap.querySelector('form'), msg = wrap.querySelector('.sl-msg');
    const say = (t, k = 'error') => { msg.textContent = t; msg.className = 'sl-msg ' + k; msg.hidden = !t; };
    form.onsubmit = async (e) => {
      e.preventDefault();
      const btn = form.querySelector('[type=submit]'); btn.disabled = true; say('');
      try { await onSubmit(form, say, close); } catch (err) { say(err.message || String(err)); } finally { btn.disabled = false; }
    };
    form.querySelector('input,select,textarea')?.focus();
  }

  async function schoolCode() {
    const { data, error } = await c.rpc('admin_student_default_code');
    return error ? null : data;
  }

  // ---------- Students list: Add student + school code ----------
  if (!onProfile) {
    const head = document.querySelector('.admin-page-head > div:last-child');
    const add = document.createElement('button');
    add.className = 'admin-btn'; add.type = 'button'; add.textContent = '＋ Add student';
    head?.prepend(add);
    add.onclick = () => modal('Add student', `
      <p style="margin:0 0 14px;color:#4d6075">The student logs in at <b>rajudrivingschool.com/students</b> with this mobile number and the school code. No email needed.</p>
      <div class="form-grid">
        <label class="wide">Full name<input name="full_name" required autocomplete="off"></label>
        <label>Mobile number<input name="phone" required inputmode="numeric" placeholder="10 digits"></label>
        <label>Date of birth<input name="date_of_birth" type="date"></label>
        <label>Blood group<select name="blood_group"><option value="">—</option>${['A+','A-','B+','B-','O+','O-','AB+','AB-'].map((b) => `<option>${b}</option>`).join('')}</select></label>
        <label>Applying for<select name="applying_for"><option value="">—</option>${[['LMV+M/cy','Car + Bike'],['LMV only','Car only'],['M/cy only','Bike only']].map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label>
        <label class="wide">Address<textarea name="address" rows="2"></textarea></label>
        <label>Pincode<input name="pincode" inputmode="numeric" maxlength="6"></label>
        <label>Email (only if they have one)<input name="email" type="email" autocomplete="off"></label>
      </div>`, async (f, say) => {
      const body = Object.fromEntries(new FormData(f).entries());
      body.phone = String(body.phone || '').replace(/\D/g, '').slice(-10);
      if (String(body.full_name || '').trim().length < 2) return say('Enter the student\'s name.');
      if (body.phone.length !== 10) return say('Enter a 10-digit mobile number.');
      const { data: same } = await c.from('student_profiles').select('full_name').ilike('phone', '%' + body.phone);
      if (same?.length && !confirm(`${same.map((s) => s.full_name).join(', ')} already use${same.length === 1 ? 's' : ''} this mobile number. Add another student with the same number?`)) return;
      const { data, error } = await c.functions.invoke('student-access', { body: { action: 'create_student', ...body } });
      if (error || !data) return say('Could not add the student. Please check the internet and try again.');
      if (data.error) return say(data.error);
      location.href = 'student.html?id=' + encodeURIComponent(data.id);
    }, 'Add student');

    const code = await schoolCode();
    if (code) {
      const card = document.createElement('section');
      card.className = 'admin-card sl-card';
      card.innerHTML = `<div><b>Student login code: <span id="slCode">${esc(code)}</span></b><small>Students log in with their mobile number and this code. A student who set their own code uses that instead.</small></div>
        <button class="admin-btn secondary" type="button" id="slChange">Change code</button>`;
      document.querySelector('.admin-page-head')?.after(card);
      $('slChange').onclick = () => modal('Change student login code', `
        <p style="margin:0 0 14px;color:#4d6075">All students who have not set their own code will use the new code from now on.</p>
        <label>New code (4 to 6 digits)<input name="code" inputmode="numeric" maxlength="6" required></label>`, async (f, say, close) => {
        const v = f.code.value.trim();
        if (!/^\d{4,6}$/.test(v)) return say('Use 4 to 6 digits.');
        const { error } = await c.rpc('admin_set_student_default_code', { p_code: v });
        if (error) return say(error.message);
        $('slCode').textContent = v; close();
      }, 'Save code');
    }
    return;
  }

  // ---------- One student: login details + reset ----------
  if (!studentId) return;
  const { data: st } = await c.from('student_profiles').select('full_name,phone,email').eq('id', studentId).maybeSingle();
  if (!st) return;
  const phone = String(st.phone || '').replace(/\D/g, '').slice(-10);
  const code = await schoolCode();
  const card = document.createElement('section');
  card.className = 'admin-card sl-card';
  card.innerHTML = phone.length === 10
    ? `<div><b>Student app login</b><small>Mobile <b>${esc(phone)}</b> + code <b>${esc(code || '1969')}</b> (or their own code, if they set one)</small></div>
       <button class="admin-btn secondary" type="button" id="slReset">Reset login code</button>`
    : `<div><b>Student app login</b><small style="color:#b4232f">No valid 10-digit mobile number saved (${esc(st.phone || 'none')}). Correct it so the student can log in with mobile + code.</small></div>`;
  card.insertAdjacentHTML('beforeend', `<a class="admin-btn" href="../booking-table/?student=${encodeURIComponent(studentId)}">▦ Book a class</a>`);
  $('profileRoot')?.before(card);
  if ($('slReset')) $('slReset').onclick = async () => {
    if (!confirm(`Reset ${st.full_name}'s login code? If they set their own code, it is removed and the school code (${code || '1969'}) works again.`)) return;
    const { error } = await c.rpc('admin_reset_student_code', { p_student_id: studentId });
    alert(error ? error.message : 'Done. ' + st.full_name + ' can log in with the school code now.');
  };
})();
