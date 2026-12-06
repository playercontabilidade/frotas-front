const state = { tenantId: '', cars: [], drivers: [], usages: [], open: [] };
const DEFAULT_API = 'http://localhost:3100';

const $ = (id) => document.getElementById(id);

function apiBase() {
  const typed = $('apiBase') && $('apiBase').value.trim();
  return (typed || localStorage.getItem('frotaApi') || DEFAULT_API).replace(/\/$/, '');
}

function token() {
  return sessionStorage.getItem('frotaToken') || '';
}

async function api(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (token()) headers.Authorization = 'Bearer ' + token();
  if (options.json) {
    headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(options.json);
  }
  const res = await fetch(apiBase() + path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== '/auth/login') {
    sessionStorage.removeItem('frotaToken');
    showLogin(data.error || 'Sessão expirada.');
    throw new Error(data.error || 'Não autenticado');
  }
  if (!res.ok) throw new Error(data.error || data.message || 'HTTP ' + res.status);
  return data;
}

function showLogin(message) {
  document.body.classList.add('locked');
  const error = $('loginError');
  if (message) {
    error.hidden = false;
    error.textContent = message;
  }
}

function showApp(username) {
  document.body.classList.remove('locked');
  const who = $('who');
  who.textContent = (username || '?').slice(0, 1).toUpperCase();
  who.title = username || '';
  $('loginError').hidden = true;
}

$('apiBase').value = localStorage.getItem('frotaApi') || DEFAULT_API;

$('loginForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  $('loginError').hidden = true;
  localStorage.setItem('frotaApi', apiBase());
  try {
    const data = await api('/auth/login', {
      method: 'POST',
      json: { username: $('username').value.trim(), password: $('password').value },
    });
    sessionStorage.setItem('frotaToken', data.token);
    sessionStorage.setItem('frotaUser', data.username);
    showApp(data.username);
    await boot();
  } catch (err) {
    if (document.body.classList.contains('locked')) {
      $('loginError').hidden = false;
      $('loginError').textContent = err.message;
    }
  }
});

$('logoutBtn').addEventListener('click', () => {
  sessionStorage.removeItem('frotaToken');
  showLogin();
});

$('refreshBtn').addEventListener('click', () => loadDashboard());
$('tenantInput').addEventListener('keydown', (event) => {
  if (event.key === 'Enter') loadDashboard();
});

async function boot() {
  const bootstrap = await api('/api/portal/bootstrap');
  if (!$('tenantInput').value.trim()) $('tenantInput').value = bootstrap.tenantId || '';
  await loadDashboard();
}

async function loadDashboard() {
  state.tenantId = $('tenantInput').value.trim();
  $('statusLine').textContent = 'Atualizando…';
  try {
    const data = await api('/api/portal/dashboard?tenantId=' + encodeURIComponent(state.tenantId));
    state.cars = data.cars || [];
    state.drivers = data.drivers || [];
    state.usages = data.usages || [];
    state.open = data.open || [];
    render(data);
    $('statusLine').textContent = 'OK · ' + formatBr(data.generatedAt);
  } catch (err) {
    $('statusLine').textContent = err.message;
  }
}

function render(data) {
  const stats = data.stats || {};
  $('statOpen').textContent = String(stats.open ?? 0);
  $('statClosed').textContent = String((stats.open || 0) + (stats.closed || 0));
  $('statKm').textContent = formatKm(stats.kmTotal);
  $('statFuel').textContent = formatMoney(stats.fuelTotal);
  $('statCars').textContent = String(stats.cars ?? 0);
  $('statDrivers').textContent = String(stats.drivers ?? 0);
  $('statSinistros').textContent = String(stats.sinistros ?? 0);
  $('generatedAt').textContent = 'gerado ' + formatBr(data.generatedAt);

  const busy = new Set(state.open.map((u) => u.carId));
  const free = state.cars.filter((c) => c.ativo !== false && !busy.has(c.id));
  $('freeLine').textContent = free.length
    ? 'Disponíveis: ' + free.map((c) => c.apelido).join(', ')
    : 'Nenhum carro disponível agora.';

  $('openList').innerHTML = state.open.length
    ? state.open.map(renderOpen).join('')
    : '<p class="empty">Nenhum carro em uso no momento.</p>';
  $('usagesBody').innerHTML = state.usages.length
    ? state.usages.map(renderUsage).join('')
    : '<tr><td colspan="8" class="empty">Sem processos.</td></tr>';
  $('carsList').innerHTML = state.cars.length
    ? state.cars.map((c) => `<article class="item"><span class="item-mark" style="background:#7059c4"></span><div><p class="item-title">${esc(c.apelido)}</p><p class="item-sub">${esc(c.modelo)} · ${esc(c.placa)}</p></div></article>`).join('')
    : '<p class="empty">Nenhum carro cadastrado.</p>';
  $('driversList').innerHTML = state.drivers.length
    ? state.drivers.map((d) => `<article class="item"><span class="item-mark"></span><div><p class="item-title">${esc(d.nome)}</p><p class="item-sub">${esc(d.phoneNumber)}</p></div></article>`).join('')
    : '<p class="empty">Nenhum motorista.</p>';
  $('fuelBody').innerHTML = (data.fuel || []).length
    ? data.fuel.map((f) => `<tr><td class="mono">${formatBr(f.createdAt)}</td><td class="mono">${formatMoney(f.amount)}</td><td class="mono">${f.liters != null ? f.liters + ' L' : '—'}</td><td>${esc(f.station || '—')}</td><td class="mono">${esc(f.conversationPhone || '')}</td></tr>`).join('')
    : '<tr><td colspan="5" class="empty">Sem abastecimentos.</td></tr>';
  $('sinistrosBody').innerHTML = (data.sinistros || []).length
    ? data.sinistros.map((s) => `<tr><td class="mono">${formatBr(s.createdAt || s.occurredAt)}</td><td>${esc(s.carApelido || '—')}</td><td>${esc(s.driverNome || s.conversationPhone || '—')}</td><td>${esc(s.local || '—')}</td><td>${esc(s.descricao || '—')}</td></tr>`).join('')
    : '<tr><td colspan="5" class="empty">Sem sinistros.</td></tr>';

  fillSelect(document.querySelector('#formRetirada select'), state.cars, (c) => c.apelido + ' (' + c.placa + ')', true);
  fillSelect(document.querySelector('#formFuel select'), state.cars, (c) => c.apelido, false);
  fillSelect(document.querySelector('#formSinistro select'), state.cars, (c) => c.apelido, false);
  fillSelect(document.querySelector('#formConsulta select'), state.cars, (c) => c.apelido + ' (' + c.placa + ')', true);
  const usageSelect = document.querySelector('#formDevolucao select');
  const current = usageSelect.value;
  usageSelect.innerHTML = state.open.length
    ? state.open.map((u) => `<option value="${esc(u.id)}">${esc(u.carApelido || 'carro')} · ${esc(u.driverNome || u.conversationPhone || '')}</option>`).join('')
    : '<option value="">Nenhum processo aberto</option>';
  if ([...usageSelect.options].some((o) => o.value === current)) usageSelect.value = current;
}

function fillSelect(select, items, label, required) {
  const current = select.value;
  const blank = required ? '' : '<option value="">—</option>';
  select.innerHTML = blank + items.map((item) => `<option value="${esc(item.id)}">${esc(label(item))}</option>`).join('');
  if ([...select.options].some((o) => o.value === current)) select.value = current;
}

function renderOpen(u) {
  const meta = [u.motivo, u.empresa].filter(Boolean).join(' · ') || ('km ' + (u.kmInicio ?? '—'));
  return `<article class="item"><span class="item-mark"></span><div><p class="item-title">${esc(u.carApelido || 'Carro')} · ${esc(u.carPlaca || 's/placa')}</p><p class="item-sub">${esc(u.driverNome || u.conversationPhone || '—')} · desde ${formatBr(u.startedAt)}</p></div><span class="item-meta">${esc(meta)}</span></article>`;
}

function renderUsage(u) {
  const open = u.status === 'OPEN';
  const km = u.kmInicio != null && u.kmFim != null ? `${num(u.kmInicio)}→${num(u.kmFim)} (${num(u.kmFim - u.kmInicio)})` : u.kmInicio != null ? `${num(u.kmInicio)}→—` : '—';
  return `<tr><td><span class="badge ${open ? 'open' : 'closed'}">${open ? 'em uso' : 'devolvido'}</span></td><td>${esc(u.carApelido || '—')}<div class="item-sub">${esc(u.carPlaca || '')}</div></td><td>${esc(u.driverNome || u.conversationPhone || '—')}</td><td>${esc(u.motivo || '—')}</td><td>${esc(u.empresa || '—')}</td><td>${formatBr(u.startedAt)}</td><td>${u.endedAt ? formatBr(u.endedAt) : '—'}</td><td>${km}</td></tr>`;
}

function bind(formId, path, build) {
  document.getElementById(formId).addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const out = form.querySelector('[data-result]');
    out.hidden = false;
    out.textContent = 'Enviando…';
    try {
      const body = await build(form);
      body.tenantId = $('tenantInput').value.trim();
      const data = await api(path, { method: 'POST', json: body });
      out.textContent = data.response || 'Registrado.';
      form.reset();
      await loadDashboard();
    } catch (err) {
      out.textContent = err.message;
    }
  });
}

bind('formRetirada', '/api/portal/retirada', (form) => withPhoto(form, fields(form, ['phone', 'carId', 'km', 'motivo', 'empresa'])));
bind('formDevolucao', '/api/portal/devolucao', (form) => withPhoto(form, fields(form, ['usageId', 'km'])));
bind('formFuel', '/api/portal/abastecimento', (form) => withPhoto(form, fields(form, ['phone', 'carId', 'amount', 'liters', 'station'])));
bind('formSinistro', '/api/portal/sinistro', (form) => withPhoto(form, fields(form, ['phone', 'carId', 'local', 'descricao'])));
bind('formCar', '/api/portal/cars', (form) => fields(form, ['apelido', 'modelo', 'placa']));
bind('formDriver', '/api/portal/drivers', (form) => fields(form, ['nome', 'phoneNumber']));

document.getElementById('formConsulta').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const out = form.querySelector('[data-result]');
  out.hidden = false;
  out.textContent = 'Consultando…';
  const carId = new FormData(form).get('carId');
  const date = new FormData(form).get('date');
  try {
    const data = await api('/api/portal/consulta?tenantId=' + encodeURIComponent($('tenantInput').value.trim()) + '&carId=' + encodeURIComponent(carId) + '&date=' + encodeURIComponent(date));
    out.textContent = data.response;
  } catch (err) {
    out.textContent = err.message;
  }
});

function fields(form, names) {
  const data = new FormData(form);
  const body = {};
  for (const name of names) {
    const value = String(data.get(name) || '').trim();
    if (value) body[name] = value;
  }
  return body;
}

async function withPhoto(form, body) {
  const file = form.querySelector('input[type="file"]')?.files?.[0];
  if (!file) return body;
  body.imageBase64 = await fileToDataUrl(file);
  body.contentType = file.type || 'image/jpeg';
  return body;
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Não li a foto.'));
    reader.readAsDataURL(file);
  });
}

function formatBr(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
}

function formatMoney(value) {
  return Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatKm(value) {
  return Number(value || 0).toLocaleString('pt-BR') + ' km';
}

function num(value) {
  return Number.isInteger(value) ? value : Math.round(value);
}

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

document.querySelectorAll('[data-tab]').forEach((button) => {
  button.addEventListener('click', () => {
    const name = button.dataset.tab;
    document.querySelectorAll('[data-tab]').forEach((tab) => tab.classList.toggle('on', tab === button));
    document.querySelectorAll('[data-panel]').forEach((panel) => {
      panel.hidden = panel.dataset.panel !== name;
    });
  });
});

if (token()) {
  showApp(sessionStorage.getItem('frotaUser') || 'admin');
  boot().catch((err) => showLogin(err.message));
}
