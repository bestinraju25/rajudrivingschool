/* Finance: money in & out, and profit or loss.
   Entries live in school_ledger and sync with the office software (Driving School Manager), both ways.
   Fees received come from fee_payments, so profit = fees + other income − money out. */
(async function () {
  const A = window.RajuAdmin;
  if (!A || !(await A.guard())) return;
  const c = A.client, esc = A.esc, money = (n) => A.money(Math.abs(n)), $ = (id) => document.getElementById(id);
  const OUT = ['Fuel', 'Staff salary', 'Rent', 'Vehicle repair & service', 'Insurance & tax', 'RTO / test fees', 'Electricity & internet', 'Office', 'Advertising', 'Other'];
  const IN = ['Licence renewal service', 'Documentation service', 'Vehicle hire', 'Other'];
  const today = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  const fyStart = () => { const t = today(), y = Number(t.slice(0, 4)), m = Number(t.slice(5, 7)); return `${m >= 4 ? y : y - 1}-04-01`; };
  const PERIODS = {
    'This month': () => [today().slice(0, 8) + '01', today()],
    'Last month': () => { const d = new Date(today().slice(0, 8) + '01T00:00:00Z'); d.setUTCDate(0); const e = d.toISOString().slice(0, 10); return [e.slice(0, 8) + '01', e]; },
    'This financial year': () => [fyStart(), today()],
    'All time': () => ['2000-01-01', '2100-01-01'],
  };
  let period = 'This month', vehicles = [];

  const css = document.createElement('style');
  css.textContent = `.mo-head{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:center}
  .mo-chips{display:flex;gap:6px;flex-wrap:wrap}.mo-chips button{border:0;border-radius:999px;padding:8px 13px;background:#edf3f8;font:inherit;font-weight:800;cursor:pointer}.mo-chips button.on{background:#0e1b33;color:#fff}
  .mo-tiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin:16px 0}
  .mo-tile{border:1px solid #e3e8f2;border-radius:16px;padding:14px 16px}.mo-tile small{display:block;color:#64758b;font-weight:800}.mo-tile strong{font-size:1.5rem}
  .mo-in{color:#0b7f56}.mo-out{color:#b4232f}
  .mo-cols{display:grid;grid-template-columns:1fr 1fr;gap:16px}.mo-bar{height:7px;border-radius:4px;margin-top:4px}
  .mo-row{display:flex;justify-content:space-between;gap:10px;padding:8px 0;border-bottom:1px solid #eef1f6}
  .mo-actions{display:flex;gap:8px;flex-wrap:wrap}.mo-del{border:0;background:#fdebec;color:#b4232f;border-radius:9px;padding:5px 9px;font-weight:800;cursor:pointer}
  .mo-form label{display:block;margin:0 0 12px;font-weight:800}.mo-form input,.mo-form select,.mo-form textarea{width:100%;padding:11px 12px;border:1px solid #cfd9e5;border-radius:11px;font:inherit;margin-top:5px;box-sizing:border-box}
  .mo-pick{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}.mo-pick button{border:0;border-radius:10px;padding:9px 12px;background:#edf3f8;font:inherit;font-weight:800;cursor:pointer}.mo-pick button.on{background:#1a56e8;color:#fff}
  @media (max-width:820px){.mo-tiles{grid-template-columns:1fr 1fr}.mo-cols{grid-template-columns:1fr}}`;
  document.head.appendChild(css);

  const box = document.createElement('section');
  box.className = 'admin-card'; box.style.marginTop = '20px';
  box.innerHTML = `<div class="card-head mo-head"><div><h2>Money in &amp; out</h2><p>Profit or loss, spending and other income. Kept in step with the office software.</p></div>
    <div class="mo-actions"><button class="admin-btn" id="moOut" type="button">− Money out</button><button class="admin-btn secondary" id="moIn" type="button">+ Other money in</button></div></div>
    <div class="card-body"><div class="mo-chips" id="moChips"></div><div id="moBody">Loading…</div></div>`;
  (document.querySelector('.stat-grid') || document.querySelector('.admin-page-head'))?.after(box);

  $('moChips').innerHTML = Object.keys(PERIODS).map((p) => `<button type="button" data-p="${p}">${p}</button>`).join('');
  $('moChips').querySelectorAll('button').forEach((b) => (b.onclick = () => { period = b.dataset.p; load(); }));

  async function load() {
    $('moChips').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.p === period));
    const [from, to] = PERIODS[period]();
    const [led, pay, veh] = await Promise.all([
      c.from('school_ledger').select('id,entry_date,kind,category,amount,note,vehicle_id').gte('entry_date', from).lte('entry_date', to).order('entry_date', { ascending: false }),
      c.from('fee_payments').select('amount,paid_on').gte('paid_on', from).lte('paid_on', to),
      c.from('school_vehicles').select('id,reg_no,active').order('reg_no'),
    ]);
    if (led.error) { $('moBody').innerHTML = `<p class="mo-out">${esc(led.error.message)}</p>`; return; }
    vehicles = veh.data || [];
    const rows = led.data || [];
    const fees = (pay.data || []).reduce((a, p) => a + Number(p.amount || 0), 0);
    const other = rows.filter((r) => r.kind === 'Income').reduce((a, r) => a + Number(r.amount), 0);
    const spent = rows.filter((r) => r.kind === 'Expense').reduce((a, r) => a + Number(r.amount), 0);
    const profit = fees + other - spent;
    const group = (kind) => Object.entries(rows.filter((r) => r.kind === kind).reduce((m, r) => (m[r.category] = (m[r.category] || 0) + Number(r.amount), m), {})).sort((a, b) => b[1] - a[1]);
    const bars = (items, total, color) => items.length ? items.map(([k, v]) => `<div style="margin:0 0 10px"><div class="mo-row" style="border:0;padding:0"><span>${esc(k)}</span><b>${money(v)}</b></div><div class="mo-bar" style="width:${Math.max(3, 100 * v / Math.max(1, total))}%;background:${color}"></div></div>`).join('') : '<p style="color:#64758b">Nothing in this period.</p>';
    const vname = (id) => vehicles.find((v) => v.id === id)?.reg_no || '';
    const day = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
    $('moBody').innerHTML = `
      <div class="mo-tiles">
        <div class="mo-tile"><small>Fees received</small><strong class="mo-in">${money(fees)}</strong></div>
        <div class="mo-tile"><small>Other money in</small><strong class="mo-in">${money(other)}</strong></div>
        <div class="mo-tile"><small>Money out</small><strong class="mo-out">${money(spent)}</strong></div>
        <div class="mo-tile"><small>${profit >= 0 ? 'Profit' : 'Loss'}</small><strong class="${profit >= 0 ? 'mo-in' : 'mo-out'}">${profit < 0 ? '−' : ''}${money(profit)}</strong></div>
      </div>
      <div class="mo-cols">
        <div><h3 style="margin:0 0 10px">Where the money went</h3>${bars(group('Expense'), spent, '#b4232f')}</div>
        <div><h3 style="margin:0 0 10px">Money in</h3>${bars([['Course & class fees', fees], ...group('Income')].filter(([, v]) => v > 0), fees + other, '#0b7f56')}</div>
      </div>
      <h3 style="margin:18px 0 6px">Entries</h3>
      ${rows.length ? rows.map((r) => `<div class="mo-row"><span><b>${esc(r.category)}</b> <small style="color:#64758b">· ${day(r.entry_date)}${r.vehicle_id ? ' · ' + esc(vname(r.vehicle_id)) : ''}${r.note ? ' · ' + esc(r.note) : ''}</small></span>
        <span style="display:flex;gap:10px;align-items:center"><b class="${r.kind === 'Expense' ? 'mo-out' : 'mo-in'}">${r.kind === 'Expense' ? '−' : '+'} ${money(Number(r.amount))}</b><button class="mo-del" type="button" data-del="${r.id}" title="Delete">Delete</button></span></div>`).join('')
        : '<p style="color:#64758b">No money in/out entries in this period. Use the buttons above, or the office software.</p>'}`;
    $('moBody').querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => {
      const r = rows.find((x) => x.id === b.dataset.del);
      if (!confirm(`Delete this ${r.kind === 'Expense' ? 'money out' : 'money in'} entry: ${r.category}, ${money(Number(r.amount))}?`)) return;
      const { error } = await c.from('school_ledger').delete().eq('id', r.id);
      if (error) return alert(error.message);
      load();
    }));
  }

  function add(kind) {
    const cats = kind === 'Expense' ? OUT : IN;
    let cat = '';
    const wrap = document.createElement('div');
    wrap.className = 'modal-backdrop open';
    wrap.innerHTML = `<div class="modal"><div class="modal-head"><h2 style="margin:0">${kind === 'Expense' ? 'Money out' : 'Other money in'}</h2><button class="modal-close" type="button">×</button></div>
      <form class="modal-body mo-form"><label>How much? (₹)<input name="amount" type="number" min="1" step="1" required></label>
      <label>${kind === 'Expense' ? 'What was it for?' : 'What is it for?'}<div class="mo-pick">${cats.map((x) => `<button type="button" data-c="${esc(x)}">${esc(x)}</button>`).join('')}</div></label>
      ${kind === 'Expense' && vehicles.some((v) => v.active) ? `<label>For which vehicle?<select name="vehicle"><option value="">Not for a vehicle</option>${vehicles.filter((v) => v.active).map((v) => `<option value="${v.id}">${esc(v.reg_no)}</option>`).join('')}</select></label>` : ''}
      <label>Date<input name="date" type="date" required value="${today()}"></label>
      <label>Note (if you want)<input name="note" maxlength="300"></label>
      <p class="mo-out" id="moMsg" hidden></p>
      <div style="display:flex;justify-content:flex-end;gap:8px"><button type="button" class="admin-btn secondary" data-cancel>Cancel</button><button type="submit" class="admin-btn">Save</button></div></form></div>`;
    document.body.appendChild(wrap);
    const close = () => wrap.remove();
    wrap.querySelector('.modal-close').onclick = close; wrap.querySelector('[data-cancel]').onclick = close;
    wrap.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => { cat = b.dataset.c; wrap.querySelectorAll('[data-c]').forEach((x) => x.classList.toggle('on', x === b)); }));
    const f = wrap.querySelector('form'), msg = (t) => { const m = wrap.querySelector('#moMsg'); m.textContent = t; m.hidden = !t; };
    f.amount.focus();
    f.onsubmit = async (e) => {
      e.preventDefault();
      if (!(Number(f.amount.value) > 0)) return msg('Enter the amount.');
      if (!cat) return msg('Choose what it was for.');
      const { error } = await c.from('school_ledger').insert({ entry_date: f.date.value, kind, category: cat, amount: Math.round(Number(f.amount.value)), note: f.note.value.trim() || null, vehicle_id: f.vehicle?.value || null });
      if (error) return msg(error.message);
      close(); load();
    };
  }
  $('moOut').onclick = () => add('Expense');
  $('moIn').onclick = () => add('Income');
  load();
})();
