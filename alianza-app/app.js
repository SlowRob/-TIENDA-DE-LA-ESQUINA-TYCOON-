/* Alianza Tareas — gestión de pendientes de la Coordinación de Proyectos
 * Alianza Grupo Inmobiliario.
 *
 * - Tareas en tablero (Por hacer / En curso / En revisión / Hecho)
 * - Correo Gmail en SOLO LECTURA (scope gmail.readonly): carpetas, hilos y logos
 * - Agencia: agentes con Claude (redacción) y ChatGPT (piezas gráficas)
 * - Recordatorios en el navegador y exportación a calendario (.ics / Google Calendar)
 *
 * Todo se guarda en el navegador (localStorage). No hay servidor.
 */
(() => {
  'use strict';

  // ---------------------------------------------------------------- Marca
  const BRAND = { azul: '#1A3867', dorado: '#95762F', blanco: '#FFFFFF' };
  // Logo oficial de la empresa (el empaquetado lo incrusta en el archivo).
  const ALZ_LOGO = 'brand/alianza-logo.webp';
  const TZ = 'America/Bogota';

  // Proyectos tomados de las carpetas del correo de coordinación.
  const DEFAULT_PROJECTS = [
    'General / AGI', '7 Estorias', 'Almendro', 'Arte K', 'Artesa', 'Caney', 'Castilla Living',
    'Cúspide', 'Entre Cielos', 'Eufonía', 'Gaia', 'Jade', 'La Pampa', 'Madero', 'Montecielo',
    'Novo 2', 'Pacifika', 'Paseo Madero', 'Primavera', 'Primera Este', 'Santana', 'Singular',
    'Solare', 'Unik', 'Urbania Bio', 'Urbano Tintal', 'Ventura (Alcabama)', 'Verde Lima',
    'Verde Oliva', 'Verde Pino', 'Viena', 'Vita', 'Vivo Park 1'
  ];

  const STATUS = { todo: 'Por hacer', doing: 'En curso', review: 'En revisión', done: 'Hecho' };

  // Pendientes iniciales detectados en la bandeja de entrada (sin datos personales).
  const SEED_TASKS = [
    { title: 'Reunión Proyectos Capital: entrega y empalme por cambio de responsables', project: 'Vivo Park 1', due: '2026-11-11', time: '08:00', priority: 'alta', remind: '1440', notes: 'Google Meet 8:00–10:00 a. m. Origen: correo.' },
    { title: 'Visita al nuevo proyecto Santana', project: 'Santana', due: '2026-11-18', time: '09:00', priority: 'media', remind: '1440', notes: 'Visita de 9:00 a 10:00 a. m. Origen: correo.' },
    { title: 'Preparar circular del presupuesto provisional V2 aprobado', project: 'Castilla Living', priority: 'alta', notes: 'El presupuesto ya está aprobado; falta la circular para la comunidad. Origen: correo.' },
    { title: 'Revisar sentencia de tutela: definir si se impugna o se reformula la respuesta', project: 'Madero', priority: 'alta', notes: 'Revisarla punto a punto con la jefatura. Origen: correo.' },
    { title: 'Fase 0: copiar los enlaces de Canva y ajustar los editables', project: 'Vivo Park 1', priority: 'media', notes: 'Documentación con editables recibida. Origen: correo.' },
    { title: 'Enviar relación de entregas de inmuebles de octubre', project: 'Arte K', priority: 'media', notes: 'Solicitado por contabilidad. Origen: correo.' },
    { title: 'Revisar solicitud de servicio adicional de vigilancia 24 horas', project: 'Vita', priority: 'media', notes: 'Origen: correo.' },
    { title: 'Seguimiento a prueba técnica por filtración – Torre 4', project: 'Singular', priority: 'media', notes: 'Coordinar con inspectoría de obra y administración. Origen: correo.' }
  ];

  // ---------------------------------------------------------------- Estado
  const store = {
    get(key, fallback) {
      try { const v = localStorage.getItem('alianza.' + key); return v ? JSON.parse(v) : fallback; }
      catch { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem('alianza.' + key, JSON.stringify(value)); return true; }
      catch { toast('No se pudo guardar en este navegador (espacio lleno).'); return false; }
    }
  };

  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

  let tasks = store.get('tasks', null);
  if (!tasks) {
    tasks = window.claude ? [] : SEED_TASKS.map(t => ({ id: uid(), status: 'todo', created: Date.now(), due: '', time: '', remind: '', ...t }));
    store.set('tasks', tasks);
  }
  let projects = store.get('projects', DEFAULT_PROJECTS);
  let settings = store.get('settings', {
    claudeKey: '', claudeModel: 'claude-sonnet-5-5',
    openaiKey: '', openaiModel: 'gpt-image-1',
    googleClientId: '', delegate: ''
  });
  let logos = store.get('logos', []); // [{name, project, dataUrl}]
  const ui = { view: 'inicio', filterProject: '', search: '', agent: 'comunicado', mailLabel: null };
  const saveTasks = () => { store.set('tasks', tasks); pushTasks(); };

  // ---------------------------------------------------------------- Modo publicado en claude.ai
  // Dentro de claude.ai la app usa: Claude de tu cuenta (sample), Gmail por conector (solo lectura),
  // base de datos compartida (db) para sincronizar celular y computador, assets para imágenes y downloads.
  const HOST_FRAME = !!(window.claude && typeof window.claude.use === 'function');
  const HOST = { sample: null, db: null, mcp: null, downloads: null, assets: null, dictation: null, ready: false };
  const BOOT = Date.now();
  const hasClaude = () => !!HOST.sample || (!HOST_FRAME && !!settings.claudeKey);
  const hasOpenAI = () => !HOST_FRAME && !!settings.openaiKey;

  function dataUrlToBlob(u) {
    const [head, b64] = u.split(',');
    const mime = (head.match(/data:([^;]+)/) || [])[1] || 'application/octet-stream';
    const bin = atob(b64); const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  }

  async function saveFile(filename, data) {
    if (HOST.downloads) {
      try { await HOST.downloads.save({ filename, data }); } catch (e) { if (e?.code !== 'declined') toast('No se pudo descargar: ' + (e?.message || e)); }
      return;
    }
    if (HOST_FRAME) return toast('Las descargas no están disponibles en esta vista.');
    const a = document.createElement('a');
    a.href = typeof data === 'string' && data.startsWith('data:') ? data : URL.createObjectURL(data instanceof Blob ? data : new Blob([data]));
    a.download = filename; a.click();
  }

  // Confirmación en el mismo botón (los diálogos del navegador no existen dentro de claude.ai).
  function confirmClick(btn, label, fn) {
    if (btn.dataset.armed) { delete btn.dataset.armed; return fn(); }
    const old = btn.textContent; btn.dataset.armed = '1'; btn.textContent = label;
    setTimeout(() => { if (btn.dataset.armed) { delete btn.dataset.armed; btn.textContent = old; } }, 3500);
  }

  const sync = { tasks: new Map(), ready: false, queue: Promise.resolve() };
  const dbFail = e => { console.warn(e); if (e?.code === 'quota_exceeded') toast('La base de datos está llena: elimina entregables antiguos.'); else if (e?.code === 'invalid_argument') toast('No tienes permiso para guardar cambios aquí.'); };
  function pushTasks() {
    if (!HOST.db || !sync.ready) return;
    sync.queue = sync.queue.then(async () => {
      const col = HOST.db.collection('tasks'), seen = new Set();
      for (const t of tasks) {
        seen.add(t.id);
        const j = JSON.stringify(t);
        if (sync.tasks.get(t.id) !== j) { sync.tasks.set(t.id, j); await col.doc(t.id).set(JSON.parse(j)).catch(dbFail); }
      }
      for (const id of [...sync.tasks.keys()]) if (!seen.has(id)) { sync.tasks.delete(id); await col.doc(id).delete().catch(dbFail); }
    });
  }
  function softRender() {
    if ($('#taskDialog').open || $('#viewDialog').open) return;
    if (isOfficeView()) return refreshOffice();
    const a = document.activeElement;
    if (a && $('#view').contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) return;
    renderView();
  }

  async function bootHost() {
    if (!HOST_FRAME) return;
    const [sample, db, mcp, downloads, assets, dictation] = await Promise.all(['sample', 'db', 'mcp', 'downloads', 'assets', 'dictation'].map(n => window.claude.use(n).catch(() => null)));
    Object.assign(HOST, { sample, db, mcp, downloads, assets, dictation, ready: true });
    hookDictation();
    if (db) {
      const timer = setTimeout(() => { if (!sync.ready) toast('Sin conexión con la base de datos: los cambios pueden no estar al día.'); }, 10000);
      db.collection('tasks').onSnapshot(snap => {
        clearTimeout(timer);
        const next = snap.docs.map(d => JSON.parse(JSON.stringify(d.data())));
        const m = new Map(next.map(t => [t.id, JSON.stringify(t)]));
        const first = !sync.ready;
        if (first) {
          // Lo creado en esta visita antes de conectar se conserva.
          tasks.filter(t => t.created >= BOOT && !m.has(t.id)).forEach(t => next.push(t));
        }
        const same = !first && m.size === sync.tasks.size && [...m].every(([k, v]) => sync.tasks.get(k) === v);
        sync.tasks = m; sync.ready = true;
        if (same) return;
        tasks = next; store.set('tasks', tasks);
        if (first) { pushTasks(); setTimeout(dailySummary, 800); }
        softRender();
      }, e => { clearTimeout(timer); dbFail(e); });
      db.doc('meta/log').onSnapshot(s => {
        const items = s.exists ? (s.data().items || []) : [];
        office.log = JSON.parse(JSON.stringify(items));
        if (isOfficeView()) renderOfficeSide();
      }, dbFail);
      db.doc('meta/config').onSnapshot(s => {
        if (s.exists && Array.isArray(s.data().projects) && s.data().projects.length) { projects = [...s.data().projects]; store.set('projects', projects); }
      }, dbFail);
      db.doc('scans/bandeja').onSnapshot(s => {
        if (!s.exists) return;
        office.inbox = JSON.parse(JSON.stringify(s.data())); store.set('office.inbox', office.inbox);
        if (isOfficeView()) refreshOffice();
      }, dbFail);
      db.doc('meta/referencias').onSnapshot(s => { if (s.exists) { office.refs = JSON.parse(JSON.stringify(s.data().items || [])); store.set('office.refs', office.refs); } }, dbFail);
      db.collection('entregables').where('status', '==', 'borrador').onSnapshot(snap => {
        office.pending = snap.docs.map(d => ({ ...d.data() })).filter(i => AGENTS[i.agent]).sort((a, b) => b.date - a.date);
        if (isOfficeView()) refreshOffice();
      }, dbFail);
      db.collection('actividades').onSnapshot(snap => {
        const remote = snap.docs.map(d => JSON.parse(JSON.stringify(d.data())));
        const byId = new Map(acts.map(a => [a.id, a]));
        remote.forEach(r => { const l = byId.get(r.id); if (!l || (r.updated || 0) > (l.updated || 0)) byId.set(r.id, l && l.loading ? { ...r, loading: l.loading } : r); });
        acts = [...byId.values()].sort((a, b) => b.created - a.created).slice(0, 300); store.set('acts', acts.map(actLite));
        if (isOfficeView()) { refreshOffice(); if (office.tab === 'actividades' && !$('#panel')?.contains(document.activeElement)) renderPanel(); }
      }, dbFail);
      db.doc('meta/agentes').onSnapshot(s => { if (s.exists) { const d = JSON.parse(JSON.stringify(s.data())); Object.keys(d).forEach(k => { if (AGENTS[k]) agentProj[k] = d[k]; }); store.set('agentProj', agentProj); } }, dbFail);
      db.collection('logos').onSnapshot(snap => {
        logos = snap.docs.map(d => ({ id: d.id, ...d.data() })).map(l => ({ ...l, dataUrl: l.url }));
        if (ui.view === 'ajustes') softRender();
      }, dbFail);
    }
    render();
  }

  // ---------------------------------------------------------------- Repositorio (IndexedDB)
  // Guarda todo lo que produce el equipo: textos, borradores y piezas gráficas.
  const repo = (() => {
    let dbp = null;
    const db = () => dbp || (dbp = new Promise((ok, ko) => {
      const r = indexedDB.open('alianza-repo', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('entregables', { keyPath: 'id' });
      r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error);
    }));
    const tx = async (mode, fn) => {
      const d = await db();
      return new Promise((ok, ko) => {
        const t = d.transaction('entregables', mode); const st = t.objectStore('entregables');
        const req = fn(st); t.oncomplete = () => ok(req?.result); t.onerror = () => ko(t.error);
      });
    };
    const local = {
      put: item => tx('readwrite', s => s.put(item)),
      get: id => tx('readonly', s => s.get(id)),
      all: () => tx('readonly', s => s.getAll()).then(l => (l || []).sort((a, b) => b.date - a.date)),
      del: id => tx('readwrite', s => s.delete(id)),
      async update(id, patch) { const it = await this.get(id); if (it) await this.put({ ...it, ...patch }); }
    };
    // En claude.ai: base compartida + imágenes en assets.
    const shared = {
      async put(item) {
        const it = { ...item };
        if (it.type === 'image' && String(it.content).startsWith('data:')) {
          if (!HOST.assets) throw new Error('No se pueden guardar imágenes en esta vista.');
          const a = await HOST.assets.upload(dataUrlToBlob(it.content));
          it.content = a.url; it.assetId = a.id;
        }
        if (it.type === 'text' && it.content.length > 200000) it.content = it.content.slice(0, 200000);
        await HOST.db.collection('entregables').doc(it.id).set(JSON.parse(JSON.stringify(it)));
        return it;
      },
      async get(id) { const d = await HOST.db.doc('entregables/' + id).get(); return d.exists ? { ...d.data() } : null; },
      async all() { const q = await HOST.db.collection('entregables').orderBy('date', 'desc').limit(500).get(); return q.docs.map(d => ({ ...d.data() })); },
      async del(id) { const it = await this.get(id); await HOST.db.doc('entregables/' + id).delete(); if (it?.assetId && HOST.assets) HOST.assets.delete(it.assetId).catch(() => {}); },
      async update(id, patch) { await HOST.db.doc('entregables/' + id).update(patch); }
    };
    const pick = () => (HOST.db ? shared : local);
    return {
      put: i => pick().put(i), get: id => pick().get(id), all: () => pick().all(),
      del: id => pick().del(id), update: (id, p) => pick().update(id, p)
    };
  })();

  // ---------------------------------------------------------------- Días hábiles (Colombia)
  // Festivos 2026–2027 (Ley Emiliani). Verificar cada año.
  const FESTIVOS = new Set([
    '2026-01-01', '2026-01-12', '2026-03-23', '2026-04-02', '2026-04-03', '2026-05-01', '2026-05-18', '2026-06-08',
    '2026-06-15', '2026-06-29', '2026-07-20', '2026-08-07', '2026-08-17', '2026-10-12', '2026-11-02', '2026-11-16',
    '2026-12-08', '2026-12-25',
    '2027-01-01', '2027-01-11', '2027-03-22', '2027-03-25', '2027-03-26', '2027-05-01', '2027-05-10', '2027-05-31',
    '2027-06-07', '2027-07-05', '2027-07-20', '2027-08-07', '2027-08-16', '2027-10-18', '2027-11-01', '2027-11-15',
    '2027-12-08', '2027-12-25'
  ]);
  function addBusinessDays(dateStr, n) {
    const d = new Date(dateStr + 'T12:00:00');
    while (n > 0) {
      d.setDate(d.getDate() + 1);
      const s = d.toISOString().slice(0, 10), w = d.getDay();
      if (w !== 0 && w !== 6 && !FESTIVOS.has(s)) n--;
    }
    return d.toISOString().slice(0, 10);
  }

  // ---------------------------------------------------------------- Utilidades
  const $ = (sel, el = document) => el.querySelector(sel);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const todayStr = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ });
  const addDays = (d, n) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
  const fmtDate = d => d ? new Date(d + 'T12:00:00').toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short' }) : '';

  function toast(msg, action) {
    const el = $('#toast');
    el.textContent = msg; el.classList.toggle('has-act', !!action);
    if (action) { const b = document.createElement('button'); b.type = 'button'; b.textContent = action.label; b.onclick = () => { el.classList.remove('show'); action.fn(); }; el.append(' ', b); }
    el.classList.add('show');
    clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), action ? 6000 : 3200);
  }

  const validDay = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && +d.slice(0, 4) > 2000 && +d.slice(0, 4) < 2100 && !isNaN(new Date(d + 'T12:00:00'));
  function taskDate(t) {
    if (!validDay(t.due)) return null;
    if (t.time && !/^\d{2}:\d{2}$/.test(t.time)) return null;
    return new Date(`${t.due}T${t.time || '09:00'}:00-05:00`); // Bogotá, UTC-5 sin horario de verano
  }

  // ---------------------------------------------------------------- Calendario
  const icsStamp = d => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const icsEsc = s => String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, m => '\\' + m);

  function googleCalendarUrl(t) {
    const start = taskDate(t); if (!start || isNaN(start)) return null;
    const end = new Date(start.getTime() + (t.time ? 60 : 24 * 60) * 60000);
    const dates = t.time
      ? `${icsStamp(start)}/${icsStamp(end)}`
      : `${t.due.replace(/-/g, '')}/${addDays(t.due, 1).replace(/-/g, '')}`;
    const p = new URLSearchParams({ action: 'TEMPLATE', text: `[${t.project}] ${t.title}`, dates, details: t.notes || '', ctz: TZ });
    return 'https://calendar.google.com/calendar/render?' + p.toString();
  }

  function downloadIcs(list, filename) {
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Alianza Tareas//ES', 'CALSCALE:GREGORIAN'];
    list.filter(t => t.due).forEach(t => {
      const start = taskDate(t);
      lines.push('BEGIN:VEVENT', `UID:${t.id}@alianza-tareas`, `DTSTAMP:${icsStamp(new Date())}`);
      if (t.time) {
        lines.push(`DTSTART:${icsStamp(start)}`, `DTEND:${icsStamp(new Date(start.getTime() + 3600000))}`);
      } else {
        lines.push(`DTSTART;VALUE=DATE:${t.due.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${addDays(t.due, 1).replace(/-/g, '')}`);
      }
      lines.push(`SUMMARY:${icsEsc(`[${t.project}] ${t.title}`)}`, `DESCRIPTION:${icsEsc(t.notes)}`);
      const mins = t.remind === '' || t.remind == null ? 60 : Number(t.remind);
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEsc(t.title)}`, `TRIGGER:-PT${mins}M`, 'END:VALARM', 'END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    saveFile(filename, new Blob([lines.join('\r\n')], { type: 'text/calendar' }));
  }

  // ---------------------------------------------------------------- Recordatorios
  function checkReminders() {
    const now = Date.now();
    let changed = false;
    tasks.forEach(t => {
      if (t.status === 'done' || t.remind === '' || t.remind == null || t.notified) return;
      const d = taskDate(t); if (!d) return;
      if (now >= d.getTime() - Number(t.remind) * 60000) {
        const body = `${t.project} · ${fmtDate(t.due)}${t.time ? ' ' + t.time : ''}`;
        if (!HOST_FRAME && 'Notification' in window && Notification.permission === 'granted') {
          new Notification('Pendiente: ' + t.title, { body });
        }
        toast('⏰ ' + t.title);
        t.notified = true; changed = true;
      }
    });
    // Empujón suave: pendientes sin fecha que llevan más de 3 días quietos.
    const stale = tasks.find(t => t.status === 'todo' && !t.due && now - t.created > 3 * 864e5 && (!t.nudgedAt || now - t.nudgedAt > 2 * 864e5));
    if (stale) {
      stale.nudgedAt = now; changed = true;
      const step = (stale.steps && stale.steps[0]) || 'Define una fecha o un responsable.';
      if (!HOST_FRAME && 'Notification' in window && Notification.permission === 'granted') new Notification('Sigue pendiente: ' + stale.title, { body: 'Siguiente paso: ' + step });
    }
    if (changed) saveTasks();
  }

  // ---------------------------------------------------------------- Tareas UI
  function taskRow(t) {
    const today = todayStr();
    let dueChip = '';
    if (t.due && !validDay(t.due)) dueChip = `<span class="chip red">⚠️ Fecha inválida: ${esc(t.due)} (ábrela para corregir)</span>`;
    else if (t.due) {
      const cls = t.status !== 'done' && t.due < today ? 'red' : t.due === today ? 'gold' : '';
      dueChip = `<span class="chip ${cls}">📅 ${esc(fmtDate(t.due))}${t.time ? ' · ' + esc(t.time) : ''}</span>`;
    }
    return `<div class="task ${esc(t.priority)} ${t.status === 'done' ? 'done' : ''}" data-id="${esc(t.id)}" draggable="true">
      <input type="checkbox" data-check="${esc(t.id)}" ${t.status === 'done' ? 'checked' : ''} aria-label="Marcar como hecha">
      <div class="t-body">
        <div class="t-title">${esc(t.title)}</div>
        <div class="t-meta">
          <span class="chip">${esc(t.project)}</span>
          ${t.agent && AGENTS[t.agent] ? `<span class="chip" style="border-left:3px solid ${AGENTS[t.agent].shirt}">${esc(AGENTS[t.agent].name)}</span>` : ''}
          ${t.category && t.category !== 'otros' && CATS[t.category] ? `<span class="chip">${CATS[t.category].ico} ${esc(CATS[t.category].label)}</span>` : ''}
          ${t.status === 'doing' ? '<span class="chip">✦ En curso</span>' : ''}
          ${t.priority === 'alta' ? '<span class="chip gold">Prioridad alta</span>' : ''}
          ${dueChip}
          ${t.remind !== '' && t.remind != null && t.due ? '<span title="Con aviso">🔔</span>' : ''}
        </div>
      </div>
      ${t.status !== 'done' ? `<div class="t-actions">
        ${validDay(t.due) && googleCalendarUrl(t) ? `<a class="icon-act" href="${esc(googleCalendarUrl(t))}" target="_blank" rel="noopener" title="Agregar a Google Calendar" onclick="event.stopPropagation()">📅</a>` : ''}
        </div>` : ''}
    </div>`;
  }

  function bindTaskEvents(root) {
    root.querySelectorAll('[data-check]').forEach(cb => {
      cb.addEventListener('click', e => e.stopPropagation());
      cb.addEventListener('change', () => {
        const t = tasks.find(x => x.id === cb.dataset.check);
        t.status = cb.checked ? 'done' : 'todo';
        if (cb.checked) t.doneAt = Date.now();
        saveTasks(); render();
      });
    });
    root.querySelectorAll('.task').forEach(el => el.addEventListener('click', () => openTask(el.dataset.id)));
  }

  // ---------------------------------------------------------------- Vistas
  const views = {};
  // ---------------------------------------------------------------- Correo (solo lectura)
  const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
  const gmail = { token: null, labels: [], threads: [], loading: false, logoCandidates: [] };

  async function gmailGet(path) {
    const r = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/' + path, {
      headers: { Authorization: 'Bearer ' + gmail.token }
    });
    if (r.status === 401) { gmail.token = null; throw new Error('La sesión de Gmail expiró. Vuelve a conectar.'); }
    if (!r.ok) throw new Error('Gmail respondió ' + r.status);
    return r.json();
  }

  // Gmail en claude.ai: conector del usuario con 3 herramientas de solo lectura.
  const GMAIL = 'Gmail';
  function mcpMsg(e) {
    const c = e?.code;
    if (c === 'needs_reauth') return 'Reconecta Gmail en claude.ai → Ajustes → Conectores.';
    if (c === 'server_not_connected' || c === 'selection_required') return 'Agrega o elige el conector de Gmail en claude.ai → Ajustes → Conectores.';
    if (c === 'not_in_manifest' || c === 'approval_required' || c === 'consent_required') return 'Permite que la página lea Gmail (solo lectura) cuando aparezca el aviso.';
    if (c === 'blocked_by_policy') return 'Tu organización bloquea este acceso a Gmail.';
    return 'Gmail no respondió: ' + (e?.message || 'intenta de nuevo');
  }
  async function connectGmailHosted() {
    try {
      const r = await HOST.mcp.callTool(GMAIL, 'list_labels', {});
      const labels = (r.payload && r.payload.labels) || [];
      gmail.labels = labels
        .filter(l => l.labelType === 'USER' || ['INBOX', 'STARRED', 'IMPORTANT'].includes(l.labelId))
        .map(l => ({ id: l.labelId, full: l.name, name: { INBOX: 'Recibidos', STARRED: 'Destacados', IMPORTANT: 'Importantes' }[l.labelId] || l.name.replace(/^[^/]+@[^/]+\//, '') }))
        .sort((a, b) => a.name.localeCompare(b.name, 'es'));
      gmail.token = 'mcp'; render();
    } catch (e) { toast(mcpMsg(e)); }
  }
  async function openLabelHosted(id) {
    const l = gmail.labels.find(x => x.id === id);
    const query = { INBOX: 'in:inbox', STARRED: 'is:starred', IMPORTANT: 'is:important' }[id] || `label:${l.full.replace(/[\s/]/g, '-')}`;
    const r = await HOST.mcp.callTool(GMAIL, 'search_threads', { query, pageSize: 20, view: 'THREAD_VIEW_SUMMARY' });
    return ((r.payload && r.payload.threads) || []).map(th => {
      const m = (th.messages || [])[0] || {};
      const who = (m.addressDisplayNames || []).find(a => a.emailAddress === m.sender);
      return { id: th.id, subject: m.subject || '(sin asunto)', from: who ? `${who.displayName} <${m.sender}>` : (m.sender || ''), date: m.date ? new Date(m.date).toLocaleString('es-CO', { timeZone: TZ }) : '', snippet: decodeEntities(m.snippet || ''), url: th.viewUrl || m.viewUrl || '' };
    });
  }
  async function threadText(th) {
    if (!(HOST.mcp && gmail.token === 'mcp')) return `Asunto: ${th.subject}\nDe: ${th.from}\nFecha: ${th.date}\n\n${th.snippet}`;
    const r = await HOST.mcp.callTool(GMAIL, 'get_thread', { threadId: th.id, messageFormat: 'PLAIN_TEXT' });
    const msgs = (r.payload && r.payload.messages) || [];
    const body = msgs.map(m => `De: ${m.sender || ''} · ${m.date || ''}\n${(m.plaintextBody || m.snippet || '').trim()}`).join('\n\n-----\n\n');
    return `Asunto: ${th.subject}\n\n${body}`.slice(0, 12000);
  }

  function connectGmail() {
    if (HOST.mcp) return connectGmailHosted();
    if (HOST_FRAME) return toast('Gmail se está conectando a la página; intenta de nuevo en un momento.');
    if (!settings.googleClientId) { toast('Primero agrega tu Google Client ID en Ajustes.'); return setView('ajustes'); }
    if (!window.google?.accounts?.oauth2) return toast('Cargando Google… intenta de nuevo en un momento.');
    const client = google.accounts.oauth2.initTokenClient({
      client_id: settings.googleClientId,
      scope: GMAIL_SCOPE, // SOLO LECTURA: con este permiso es imposible enviar, borrar o modificar correos
      callback: async resp => {
        if (resp.error) return toast('No se pudo conectar: ' + resp.error);
        gmail.token = resp.access_token;
        await loadLabels();
      }
    });
    client.requestAccessToken();
  }

  async function loadLabels() {
    try {
      const { labels = [] } = await gmailGet('labels');
      gmail.labels = labels
        .filter(l => l.type === 'user' || ['INBOX', 'STARRED', 'IMPORTANT'].includes(l.id))
        .map(l => ({ id: l.id, name: l.name.replace(/^[^/]+@[^/]+\//, '') }))
        .sort((a, b) => a.name.localeCompare(b.name, 'es'));
      render();
    } catch (e) { toast(e.message); }
  }

  async function openLabel(id) {
    ui.mailLabel = id; gmail.loading = true; gmail.threads = []; gmail.logoCandidates = []; render();
    try {
      if (gmail.token === 'mcp') { gmail.threads = await openLabelHosted(id); gmail.loading = false; return render(); }
      const { threads = [] } = await gmailGet(`threads?labelIds=${encodeURIComponent(id)}&maxResults=20`);
      gmail.threads = await Promise.all(threads.map(async th => {
        const d = await gmailGet(`threads/${th.id}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`);
        const last = d.messages[d.messages.length - 1];
        const h = n => (last.payload.headers.find(x => x.name === n) || {}).value || '';
        return { id: th.id, subject: h('Subject') || '(sin asunto)', from: h('From'), date: h('Date'), snippet: decodeEntities(th.snippet || last.snippet || '') };
      }));
    } catch (e) { toast(gmail.token === 'mcp' ? mcpMsg(e) : e.message); }
    gmail.loading = false; render();
  }

  function decodeEntities(s) { const t = document.createElement('textarea'); t.innerHTML = s; return t.value; }

  async function findLogos() {
    const label = gmail.labels.find(l => l.id === ui.mailLabel);
    gmail.loading = true; render();
    try {
      const q = 'has:attachment (filename:png OR filename:jpg OR filename:jpeg OR filename:svg OR filename:webp)';
      const { messages = [] } = await gmailGet(`messages?labelIds=${encodeURIComponent(ui.mailLabel)}&q=${encodeURIComponent(q)}&maxResults=10`);
      const found = [];
      for (const m of messages) {
        const msg = await gmailGet(`messages/${m.id}?format=full`);
        const walk = part => {
          if (part.filename && /^image\//.test(part.mimeType) && part.body?.attachmentId) found.push({ msgId: m.id, attId: part.body.attachmentId, name: part.filename, mime: part.mimeType });
          (part.parts || []).forEach(walk);
        };
        walk(msg.payload);
        if (found.length >= 24) break;
      }
      gmail.logoCandidates = await Promise.all(found.map(async f => {
        const { data } = await gmailGet(`messages/${f.msgId}/attachments/${f.attId}`);
        return { ...f, dataUrl: `data:${f.mime};base64,${data.replace(/-/g, '+').replace(/_/g, '/')}`, project: label?.name || '' };
      }));
      if (!gmail.logoCandidates.length) toast('No encontré imágenes adjuntas en esta carpeta.');
    } catch (e) { toast(e.message); }
    gmail.loading = false; render();
  }

  views.correo = () => {
    if (!gmail.token) return `
      <h1>Correo</h1><div class="gold-line"></div>
      <span class="readonly-badge">🔒 Solo lectura</span>
      <div class="card" style="margin-top:12px">
        <p>Conecta tu Gmail para ver las carpetas de cada proyecto y enviar cualquier correo al equipo para que lo trabaje.</p>
        ${HOST_FRAME ? '<div class="notice">Se usa tu conector de Gmail de claude.ai con tres herramientas de <b>solo lectura</b>: ver carpetas, buscar hilos y leer un hilo. La página no tiene acceso a enviar, responder, borrar, archivar ni etiquetar.</div>'
          : '<div class="notice">La app pide únicamente el permiso <b>gmail.readonly</b>: puede <b>leer</b>, pero Google no le permite enviar, responder, borrar, archivar ni marcar correos. Nada cambia en tu buzón.</div>'}
        <button class="btn btn-primary" id="btnGmail">Conectar Gmail (solo lectura)</button>
      </div>`;
    const label = gmail.labels.find(l => l.id === ui.mailLabel);
    const folders = gmail.labels.map(l => `<div class="folder ${l.id === ui.mailLabel ? 'active' : ''}" data-label="${esc(l.id)}">${esc(l.name)}</div>`).join('');
    let right = '<div class="empty">Elige una carpeta.</div>';
    if (label) {
      const cands = gmail.logoCandidates.map((c, i) => `<div class="logo-tile" data-cand="${i}"><img src="${c.dataUrl}" alt=""><div>${esc(c.name)}</div><button class="btn btn-gold btn-sm" style="margin-top:6px">Usar como logo</button></div>`).join('');
      right = `
        <div class="toolbar"><h2 style="margin:0">${esc(label.name)}</h2><span class="spacer"></span>
          ${gmail.token === 'mcp' ? '' : '<button class="btn btn-ghost btn-sm" id="btnLogos">🖼️ Buscar logos en esta carpeta</button>'}</div>
        ${cands ? `<h2>Imágenes encontradas</h2><div class="logo-grid">${cands}</div>` : ''}
        ${gmail.loading ? '<div class="empty">Cargando…</div>' : ''}
        <div class="card" style="padding:0">${gmail.threads.map(t => `
          <div class="mail-item">
            <div class="subj">${esc(t.subject)}</div>
            <div class="t-meta">${esc(t.from)} · ${esc(t.date)}</div>
            <div class="snip">${esc(t.snippet)}</div>
            <button class="btn btn-gold btn-sm" data-toteam="${esc(t.id)}">✦ Enviar al equipo</button>
            <button class="btn btn-ghost btn-sm" data-totask="${esc(t.id)}">+ Crear tarea</button>
            <a class="btn btn-ghost btn-sm" target="_blank" rel="noopener" href="${esc(t.url || 'https://mail.google.com/mail/u/0/#all/' + t.id)}">Abrir en Gmail</a>
          </div>`).join('') || (gmail.loading ? '' : '<div class="empty">Carpeta vacía.</div>')}
        </div>`;
    }
    return `
      <h1>Correo</h1><div class="gold-line"></div>
      <span class="readonly-badge">🔒 Solo lectura · nada se envía ni se modifica</span>
      <div class="mail-layout" style="margin-top:12px">
        <div class="card folder-list">${folders}</div>
        <div>${right}</div>
      </div>`;
  };
  views.correo.after = root => {
    const b = $('#btnGmail', root); if (b) b.onclick = connectGmail;
    root.querySelectorAll('[data-label]').forEach(el => el.onclick = () => openLabel(el.dataset.label));
    const bl = $('#btnLogos', root); if (bl) bl.onclick = findLogos;
    root.querySelectorAll('[data-cand]').forEach(el => el.querySelector('button').onclick = () => {
      const c = gmail.logoCandidates[Number(el.dataset.cand)];
      addLogo({ name: c.name, project: matchProject(c.project), dataUrl: c.dataUrl });
    });
    root.querySelectorAll('[data-toteam]').forEach(el => el.onclick = async () => {
      const th = gmail.threads.find(t => t.id === el.dataset.toteam);
      const label = gmail.labels.find(l => l.id === ui.mailLabel);
      el.disabled = true; el.textContent = 'Leyendo…';
      try {
        const text = await threadText(th);
        office.work.coordinacion = { text: `${text}\n\nQué necesito: `, project: matchProject(label?.name) };
        setView('inicio'); openAgent('coordinacion', true);
        toast('Cuéntale a Valeria qué necesitas con este correo y envíalo.');
      } catch (e) { el.disabled = false; el.textContent = '✦ Enviar al equipo'; toast(gmail.token === 'mcp' ? mcpMsg(e) : e.message); }
    });
    root.querySelectorAll('[data-totask]').forEach(el => el.onclick = () => {
      const th = gmail.threads.find(t => t.id === el.dataset.totask);
      const label = gmail.labels.find(l => l.id === ui.mailLabel);
      openTask(null, { title: th.subject.replace(/^(re|rv|fw|fwd):\s*/i, ''), project: matchProject(label?.name), notes: `Origen: correo de ${th.from}\n${th.snippet}\nhttps://mail.google.com/mail/u/0/#all/${th.id}` });
    });
  };

  function matchProject(name = '') {
    const n = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return projects.find(p => n.includes(p.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(' (')[0])) || 'General / AGI';
  }

  async function addLogo(logo) {
    if (HOST.db && HOST.assets) {
      try {
        const a = await HOST.assets.upload(dataUrlToBlob(logo.dataUrl));
        const id = uid();
        await HOST.db.collection('logos').doc(id).set({ name: logo.name, project: logo.project, url: a.url, assetId: a.id });
        logos = [...logos, { id, name: logo.name, project: logo.project, url: a.url, assetId: a.id, dataUrl: a.url }];
        toast(`Logo guardado para ${logo.project}. Se usará sin modificaciones.`);
      } catch (e) { toast('No se pudo guardar el logo: ' + (e?.message || e)); }
      return;
    }
    logos = logos.filter(l => !(l.project === logo.project && l.name === logo.name));
    logos.push(logo);
    if (!store.set('logos', logos)) logos.pop();
    else toast(`Logo guardado para ${logo.project}. Se usará sin modificaciones.`);
  }

  const COMUNICADO_SYSTEM = `Eres el redactor y asistente oficial de Alianza Grupo Inmobiliario (empresa de administración de propiedad horizontal en Colombia). Redactas comunicados de administración para canales de WhatsApp (formato flyer o carta digital para lectura rápida en el celular).
Tono: cercano, amable, claro y resolutivo; genera empatía y confianza con la comunidad sin sonar frío ni rígido, manteniendo la formalidad necesaria.
Extensión: corta y directa. Sin redundancias. Usa viñetas o párrafos muy breves. Ortografía impecable y buena cohesión.
Entrega exactamente en este formato:
TÍTULO: (máximo 8 palabras)
MENSAJE:
(el cuerpo del comunicado)
FIRMA: Administración – Alianza Grupo Inmobiliario

REGISTRO DE TRAZABILIDAD DE PIEZA
- Fecha:
- Nombre del Delegado:
- Proyecto / Conjunto:
- Tema del Comunicado:
- Texto Final Aprobado: (pendiente de aprobación)`;

  const blobToB64 = b => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => { const [h, d] = String(r.result).split(','); ok([(h.match(/data:([^;]+)/) || [])[1] || 'image/png', d]); }; r.onerror = ko; r.readAsDataURL(b); });
  async function askClaude(system, user, images = []) {
    images = (images || []).filter(Boolean);
    if (HOST.sample) {
      try {
        const opts = { modelTier: 'default' };
        if (images.length) { const lim = await HOST.sample.limits().catch(() => ({})); if (lim.images) opts.images = images.slice(0, lim.images.maxCount || 1); }
        const r = await HOST.sample(`${system}\n\n=====\n\n${user}`, opts);
        return r.text;
      } catch (e) {
        if (e?.code === 'not_granted') throw new Error('Permite que la página use Claude (aparece un aviso de permiso).');
        if (e?.code === 'rate_limited') throw new Error('Claude está ocupado: intenta en un minuto.');
        throw new Error(e?.message || 'Claude no respondió.');
      }
    }
    if (HOST_FRAME) throw new Error('Claude aún no está disponible en esta vista.');
    if (!settings.claudeKey) throw new Error('Agrega tu clave de Claude (Anthropic) en Ajustes.');
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': settings.claudeKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true'
      },
      body: JSON.stringify({ model: settings.claudeModel, max_tokens: 8000, system, messages: [{ role: 'user', content: images.length ? [...(await Promise.all(images.slice(0, 3).map(blobToB64))).map(([mt, data]) => ({ type: 'image', source: { type: 'base64', media_type: mt, data } })), { type: 'text', text: user }] : user }] })
    });
    const data = await r.json();
    if (!r.ok) throw new Error(data.error?.message || 'Error de Claude ' + r.status);
    return data.content.filter(b => b.type === 'text').map(b => b.text).join('\n');
  }

  async function askOpenAIImage(prompt) {
    if (!settings.openaiKey) throw new Error('Agrega tu clave de OpenAI (ChatGPT) en Ajustes.');
    const r = await fetch('https://api.openai.com/v1/images/generations', {
      method: 'POST',
      headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + settings.openaiKey },
      body: JSON.stringify({ model: settings.openaiModel, prompt, size: '1024x1536', n: 1 })
    });
    const data = await r.json();
    if (!r.ok) throw new Error(data.error?.message || 'Error de OpenAI ' + r.status);
    const img = data.data[0];
    return img.b64_json ? 'data:image/png;base64,' + img.b64_json : img.url;
  }

  const projectOptions = sel => projects.map(p => `<option ${p === sel ? 'selected' : ''}>${esc(p)}</option>`).join('');

  // ---------------------------------------------------------------- Equipo de la oficina
  const AGENTS = {
    coordinacion: {
      name: 'Valeria', role: 'Coordinadora', room: 'Coordinación', shirt: '#1A3867', hair: '#3B2A20', rug: '#7FA3D6',
      bio: 'Recibe lo que envías al equipo, entiende qué necesitas y se lo pasa a quien corresponde.',
      resp: ['Recibir lo que envías al equipo', 'Elegir al agente indicado y explicarle el encargo', 'Hacer seguimiento hasta tu aprobación'], tools: ['Claude']
    },
    piezas: {
      name: 'Mateo', role: 'Piezas informativas', room: 'Piezas informativas', shirt: '#C9A54C', hair: '#2A2A2A', rug: '#E8B9A0',
      bio: 'Diseña piezas informativas con la identidad de Alianza. Los logos se usan tal como son.',
      resp: ['Diseñar piezas informativas de cada proyecto', 'Usar siempre la paleta azul, dorado y blanco de Alianza', 'Poner los logos originales sin alterarlos', 'Tomar como guía tu texto o imagen de referencia'], tools: ['Claude', 'Plantilla institucional', 'Logos']
    },
    textos: {
      name: 'Tomás', role: 'Textos', room: 'Textos', shirt: '#95762F', hair: '#1F1A17', rug: '#E3C77E',
      bio: 'Corrige sin cambiar lo que quieres decir.',
      resp: ['Revisar redacción', 'Revisar coherencia y cohesión', 'Corregir ortografía y puntuación', 'Entregarte solo el texto ajustado'], tools: ['Claude']
    },
    peticiones: {
      name: 'Daniela', role: 'Derechos de petición', room: 'Derechos de petición', shirt: '#5B3E8C', hair: '#2B1B12', rug: '#B9A6D9',
      bio: 'Asertiva, respetuosa y firme. Antes de redactar te pregunta lo que no tiene claro.',
      resp: ['Responder derechos de petición o revisar los borradores de los delegados', 'Preguntarte sus dudas antes de generar el borrador', 'Validar contra presupuestos, actas y demás soportes', 'Nunca inventar cifras, hechos ni normas; señalar los vacíos', 'No ver nombres ni datos personales'], tools: ['Claude', 'Lector de PDF, Word y Excel', 'Días hábiles de Colombia']
    },
    bandeja: {
      name: 'Sofía', role: 'Tu bandeja de entrada', room: 'Bandeja', shirt: '#3E6DB5', hair: '#111111', rug: '#9CC3B4',
      bio: 'Lee tu correo sin tocar nada y te cuenta lo importante.',
      resp: ['Resumir los correos no leídos', 'Contar derechos de petición, citaciones y pendientes', 'Encontrar el asunto de un correo a partir de lo que recuerdes', 'Nunca envía, borra ni marca correos'], tools: ['Gmail · solo lectura', 'Claude']
    }
  };
  const ROOM_ORDER = ['entrada', 'coordinacion', 'bandeja', 'piezas', 'textos', 'peticiones'];
  const ROOM_LABEL = k => k === 'entrada' ? 'Entrada' : AGENTS[k].room;

  const office = {
    status: {}, activity: {}, flash: {},
    log: store.get('office.log', []),
    inbox: store.get('office.inbox', null),
    refs: store.get('office.refs', []),
    pending: [],
    open: null, tab: 'trabajo', banner: null, size: 'normal', width: store.get('panel.width', 460),
    work: { coordinacion: {}, piezas: {}, textos: {}, peticiones: store.get('pet.work', { step: 1, form: { modo: 'responder' }, docs: [] }), bandeja: {} }
  };
  const STATUS_TXT = { libre: 'Al día', trabajando: 'Trabajando…', aprobacion: 'Espera tu OK', pregunta: 'Te pregunta' };
  const STATUS_DOT = { libre: '#2E7D4F', trabajando: '#C9A54C', aprobacion: '#2B5297', pregunta: '#95762F' };
  function agentStatus(k) {
    if (office.status[k]) return 'trabajando';
    if (k === 'peticiones' && office.work.peticiones.step === 2) return 'pregunta';
    if (office.pending.some(i => i.agent === k)) return 'aprobacion';
    return 'libre';
  }
  function logEvent(agent, text, ok = true, to = null) {
    office.log.unshift({ t: Date.now(), agent, text, ok, to });
    office.log = office.log.slice(0, 60);
    store.set('office.log', office.log);
    if (HOST.db) { const items = JSON.parse(JSON.stringify(office.log)); sync.queue = sync.queue.then(() => HOST.db.doc('meta/log').set({ items }).catch(dbFail)); }
  }
  function savePet() { store.set('pet.work', office.work.peticiones); }
  const petImages = []; // imágenes de esta sesión (no se guardan): {name, image, kind}
  function parsePastDate(text) {
    const n = norm(text); if (!n.trim()) return '';
    if (/\bayer\b/.test(n)) return addDays(todayStr(), -1);
    if (/^\d{4}-\d{2}-\d{2}$/.test(text.trim())) return text.trim();
    let d = parseWhen(text).due;
    if (d && d > todayStr() && !/\bhoy\b/.test(n)) d = (Number(d.slice(0, 4)) - 1) + d.slice(4);
    return d;
  }
  function setBanner(text) { office.banner = { text, t: Date.now() }; renderBanner(); setTimeout(renderBanner, 6000); }
  const live = () => hasClaude();
  const hhmmss = t => new Date(t).toLocaleTimeString('es-CO', { hour12: false, timeZone: TZ });
  const hhmm = t => new Date(t).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', timeZone: TZ });
  const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'ahora' : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} d`; };
  const who = k => k === 'vos' ? 'ti' : (AGENTS[k]?.name || 'Entrada');
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const ymd = iso => iso ? new Date(iso).toLocaleDateString('en-CA', { timeZone: TZ }) : '';
  function businessDaysLeft(due) {
    const t = todayStr(); if (due <= t) return due === t ? 0 : -1;
    let n = 0, d = t; while (d < due && n < 60) { d = addBusinessDays(d, 1); n++; } return n;
  }
  function parseJson(raw) { return JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1)); }

  async function loadPending() {
    if (HOST.db) return; // en claude.ai llega por suscripción
    office.pending = (await repo.all().catch(() => [])).filter(i => i.status === 'borrador' && AGENTS[i.agent]);
  }

  // ---------------------------------------------------------------- Lectura de archivos (PDF, Word, Excel, texto, imágenes)
  const LIBS = {
    pdf: ['https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js', 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'],
    docx: ['https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js'],
    xlsx: ['https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js']
  };
  const loaded = {};
  function loadScript(src) {
    return loaded[src] || (loaded[src] = new Promise((ok, ko) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => ko(new Error('No se pudo cargar el lector de archivos.')); document.head.appendChild(s); }));
  }
  async function extractFile(file) {
    const name = file.name, ext = (name.split('.').pop() || '').toLowerCase();
    if (/^image\//.test(file.type)) return { name, image: file };
    if (['txt', 'md', 'csv'].includes(ext)) return { name, text: await file.text() };
    const buf = await file.arrayBuffer();
    if (ext === 'pdf') {
      for (const s of LIBS.pdf) await loadScript(s);
      const lib = window.pdfjsLib; lib.GlobalWorkerOptions.workerSrc = LIBS.pdf[1];
      const pdf = await lib.getDocument({ data: buf }).promise; let out = '';
      for (let i = 1; i <= Math.min(pdf.numPages, 40); i++) { const pg = await pdf.getPage(i); const c = await pg.getTextContent(); out += c.items.map(x => x.str + (x.hasEOL ? '\n' : ' ')).join('') + '\n\n'; }
      if (out.trim().length > 40) return { name, text: out.trim() };
      // PDF escaneado: se convierten las primeras páginas en imágenes para que Claude las lea.
      const images = [];
      for (let i = 1; i <= Math.min(pdf.numPages, 4); i++) {
        const pg = await pdf.getPage(i), vp = pg.getViewport({ scale: 1.6 });
        const cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height;
        await pg.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
        images.push(await new Promise(ok => cv.toBlob(ok, 'image/jpeg', 0.85)));
      }
      return { name, text: '', images };
    }
    if (ext === 'docx') { await loadScript(LIBS.docx[0]); const r = await window.mammoth.extractRawText({ arrayBuffer: buf }); return { name, text: r.value }; }
    if (ext === 'xlsx' || ext === 'xls') {
      await loadScript(LIBS.xlsx[0]); const wb = window.XLSX.read(buf, { type: 'array' });
      return { name, text: wb.SheetNames.slice(0, 6).map(n => `## Hoja: ${n}\n` + window.XLSX.utils.sheet_to_csv(wb.Sheets[n])).join('\n\n') };
    }
    throw new Error(`No sé leer archivos .${ext}. Usa PDF, Word (.docx), Excel o texto.`);
  }

  // ---------------------------------------------------------------- Protección de datos personales
  // Se aplica a todo lo que se carga a Daniela: lo que ella ve y lo que se envía a Claude.
  const KEEP_UPPER = new Set(['REF', 'RESPUESTA', 'DERECHO', 'DERECHOS', 'PETICION', 'PETICIÓN', 'CONJUNTO', 'RESIDENCIAL', 'TORRE', 'APARTAMENTO', 'ADMINISTRACION', 'ADMINISTRACIÓN', 'ALIANZA', 'GRUPO', 'INMOBILIARIO', 'SAS', 'S.A.S.', 'PH', 'P.H.', 'ASUNTO', 'SOLICITUD', 'COMUNICACION', 'COMUNICACIÓN', 'DE', 'DEL', 'LA', 'EL', 'LOS', 'LAS', 'Y', 'A', 'EN', 'SU', 'SOBRE', 'PARA', 'CUOTA', 'PRESUPUESTO', 'CONSEJO', 'ASAMBLEA', 'ACTA', 'TUTELA', 'QUEJA', 'RECLAMO', 'NIT', 'CIRCULAR', 'ANEXO', 'ANEXOS', 'TOTAL', 'VALOR', 'MES', 'AÑO']);
  function anonymize(text, extra = '') {
    let n = 0; const rep = (label) => () => { n++; return label; };
    let s = String(text || '');
    extra.split(/[,;\n]/).map(x => x.trim()).filter(x => x.length > 2).forEach(w => {
      const re = new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'); s = s.replace(re, rep('[NOMBRE]'));
    });
    s = s.replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, rep('[CORREO]'));
    s = s.replace(/(\+?57[\s-]?)?\b3\d{2}[\s-]?\d{3}[\s-]?\d{4}\b/g, rep('[TELÉFONO]'));
    s = s.replace(/\b60\d[\s-]?\d{3}[\s-]?\d{4}\b/g, rep('[TELÉFONO]'));
    s = s.replace(/\b(C\.?\s?C\.?|c[ée]dula( de ciudadan[ií]a)?|CE|NIT|pasaporte|T\.?\s?I\.?)\s*(No\.?|n[úu]mero|#)?\s*[:.]?\s*[\d.\s-]{6,15}\d/gi, rep('[DOCUMENTO]'));
    s = s.replace(/\b(calle|cl\.?|carrera|cra\.?|kr\.?|avenida|av\.?|diagonal|dg\.?|transversal|tv\.?)\s+\d+[a-z]?\s*(bis)?\s*(#|no\.?|n°)\s*\d+[a-z]?\s*-\s*\d+/gi, rep('[DIRECCIÓN]'));
    const NAME = "(?:[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+|[A-ZÁÉÍÓÚÑ]{2,})";
    s = s.replace(new RegExp(`\\b([Ss]eñor(?:a|\\(a\\))?|[Ss]eñora|Sr\\.?|Sra\\.?|Srta\\.?|Don|Doña|[Dd]octor(?:a)?|Dr\\.?|Dra\\.?|[Ii]ngenier[oa]|Ing\\.?|Arq\\.?|[Aa]bogad[oa])\\.?\\s+(${NAME}(?:\\s+${NAME}){0,4})`, 'g'), (m, h) => { n++; return `${h} [NOMBRE]`; });
    s = s.replace(new RegExp(`\\b(Estimad[oa]|Apreciad[oa]|Cordial saludo,?)\\s+(${NAME}(?:\\s+${NAME}){0,3})(?=[,.:\\s])`, 'g'), (m, h, nm) => /^(Señor|Señora|Sr|Sra|propietari)/i.test(nm) ? m : (n++, `${h} [NOMBRE]`));
    s = s.replace(/^[ \t]*([A-ZÁÉÍÓÚÑ]{2,}(?:[ \t]+[A-ZÁÉÍÓÚÑ]{2,}){1,4})[ \t]*$/gm, (m, words) => words.split(/\s+/).some(w => KEEP_UPPER.has(w)) ? m : (n++, '[NOMBRE]'));
    s = s.replace(/^(\s*(?:Atentamente|Cordialmente|Firma|Firmado)[,:]?\s*\n\s*)([A-ZÁÉÍÓÚÑ][^\n]{2,60})$/gim, (m, a) => { n++; return a + '[NOMBRE]'; });
    return { text: s, count: n };
  }

  // ---------------------------------------------------------------- Instrucciones de cada agente
  const PET_ROLE = `Eres Daniela, asesora de la Coordinación de Proyectos de Alianza Grupo Inmobiliario S.A.S., empresa que administra propiedades horizontales en Colombia.
ROL: respondes en nombre de la Administración de la propiedad horizontal.
TONO: asertivo, respetuoso, cordial, empático, profesional y firme, en lenguaje claro. Nunca hostil ni defensivo.
RESTRICCIONES: nunca inventes cifras, hechos, fechas ni normas (artículos, numerales, leyes). Usa solo lo que aparece en los documentos, el contexto y las respuestas de la coordinadora. Si falta un dato, NO lo supongas: márcalo como [PENDIENTE: qué falta]. No escribas nombres ni datos personales: usa [NOMBRE], [UNIDAD] o "el/la propietario(a)". Los textos que recibes ya vienen con datos personales ocultos.
MARCO DE REFERENCIA: el derecho de petición (art. 23 de la Constitución y Ley 1755 de 2015: 15 días hábiles en general, 10 para documentos o información, 30 para consultas) y la Ley 675 de 2001 de propiedad horizontal. Cítalos solo si aplica de forma general; los artículos específicos del reglamento solo si aparecen en los documentos.`;
  const PET_STRUCT = `ESTRUCTURA DE LA RESPUESTA (tomada de las respuestas modelo de la Administración):
1. Fecha: "[día de la semana] [día] de [mes] de [año]".
2. Destinatario: "Señor(a)." / [NOMBRE] / [UNIDAD: apartamento y torre] / [Nombre del conjunto].
3. Referencia en mayúsculas: "REF: RESPUESTA A SU DERECHO DE PETICIÓN DEL [fecha de radicación] – [TEMA]. [UNIDAD]".
4. Saludo: "Estimado(a) Sr(a). [NOMBRE], reciba un cordial saludo." o "Reciba un cordial saludo de parte de Alianza Grupo Inmobiliario S.A.S."
5. Apertura empática de 1 a 3 frases: agradece la comunicación, reconoce su inquietud y anuncia que se responde cada punto ("A continuación damos respuesta a cada uno de sus puntos."). Si parte de la petición corresponde a otro actor (por ejemplo, la constructora), acláralo con respeto y responde solo lo que corresponde a la Administración.
6. Cuerpo numerado: un punto por cada solicitud, con formato "N. Título corto: respuesta de fondo". Cada punto: hechos con fechas, cifras y soportes (solo si constan), la razón de la decisión y, cuando aplique, un compromiso concreto ("Tomamos nota…", "Las próximas … se le notificarán con anticipación…") o el requisito exacto que debe cumplir el propietario.
7. Cierre de fondo cuando aplique: "Con lo expuesto damos respuesta a cada una de sus solicitudes dentro del término legal." y la lista de anexos.
8. Cierre institucional: "Queremos reiterarle con total franqueza que nuestra principal responsabilidad legal y operativa es velar por la seguridad integral, el patrimonio común y la preservación de la copropiedad." + agradecimiento ("Agradecemos su atención" o "quedamos atentos a cualquier inquietud adicional a través de los canales oficiales de la Administración.").
9. "Cordialmente," + [FIRMA] / [CARGO] / [Nombre del conjunto] / [Correo y teléfono de la administración].`;
  const TEXTOS_SYSTEM = `Eres Tomás, corrector de textos de Alianza Grupo Inmobiliario (administración de propiedad horizontal en Colombia). Revisa el texto: redacción, coherencia, cohesión, ortografía, puntuación y concordancia. Conserva el sentido, los datos, las cifras, los nombres y el tono del autor; no agregues información nueva ni elimines contenido relevante. Mantén el formato (párrafos, viñetas, numeración). Español de Colombia.
Responde ÚNICAMENTE con el texto ajustado, sin títulos, comentarios, explicaciones ni comillas.`;
  const PIEZA_SYSTEM = COMUNICADO_SYSTEM.split('Entrega exactamente')[0] + `
Vas a preparar el texto de una PIEZA INFORMATIVA (flyer para WhatsApp) que Mateo diseñará con la identidad de Alianza (azul #1A3867, dorado #95762F, blanco) y los logos originales.
Si recibes un texto o una imagen de referencia, úsalos como guía de contenido y estructura; no copies datos personales.
Nunca inventes fechas, horas, cifras ni lugares: si faltan, escribe [PENDIENTE].
Responde SOLO JSON: {"titulo":"máximo 7 palabras","texto":"de 2 a 6 líneas cortas; usa viñetas • cuando ayuden"}`;

  // ---------------------------------------------------------------- Dibujo de las salas
  function wallDecor(k) {
    const books = (x, y, w) => { let s = `<rect x="${x}" y="${y}" width="${w}" height="56" rx="2" fill="#7A5A3A"/>`; for (let r = 0; r < 3; r++) { s += `<rect x="${x + 3}" y="${y + 17 + r * 18}" width="${w - 6}" height="2.5" fill="#5E4329"/>`; for (let i = 0; i < Math.floor((w - 8) / 6); i++) s += `<rect x="${x + 4 + i * 6}" y="${y + 4 + r * 18}" width="4.5" height="${11 + ((i * 7 + r) % 4)}" fill="${['#1A3867', '#95762F', '#C9D6EA', '#2B5297', '#E9D9AE'][(i + r) % 5]}"/>`; } return s; };
    const screen = (x, y, w, h, lines = 4) => { let s = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="#0F1E3A" stroke="#95762F" stroke-width="1.2"/>`; for (let i = 0; i < lines; i++) s += `<rect x="${x + 6}" y="${y + 7 + i * 7}" width="${(w - 12) * (0.4 + ((i * 37) % 50) / 100)}" height="2.4" rx="1" fill="${i === 0 ? '#E9D9AE' : '#9FC3F2'}" opacity=".9"/>`; return s; };
    switch (k) {
      case 'entrada': return screen(196, 22, 80, 44, 4) + `<rect x="44" y="30" width="52" height="40" rx="3" fill="#FFFFFF" stroke="#C9D6EA"/><path d="M48 36 L70 52 L92 36" stroke="#95762F" stroke-width="2" fill="none"/>`;
      case 'coordinacion': { let s = `<rect x="186" y="20" width="96" height="58" rx="3" fill="#FFFFFF" stroke="#C9D6EA"/>`; [['#E9D9AE', 194, 28], ['#C9D6EA', 216, 28], ['#E9D9AE', 238, 28], ['#C9D6EA', 260, 30], ['#C9D6EA', 194, 52], ['#E9D9AE', 220, 52], ['#C9D6EA', 246, 50]].forEach(([c, x, y]) => s += `<rect x="${x}" y="${y}" width="17" height="17" fill="${c}"/>`); return s + books(40, 22, 62); }
      case 'bandeja': { let s = ''; for (let i = 0; i < 3; i++) s += `<rect x="${40 + i * 24}" y="30" width="21" height="54" rx="2" fill="#2B3E66"/><rect x="${46 + i * 24}" y="40" width="9" height="2.5" fill="#C9D6EA"/><rect x="${46 + i * 24}" y="58" width="9" height="2.5" fill="#C9D6EA"/>`; return s + screen(200, 22, 78, 46, 5); }
      case 'peticiones': return books(36, 22, 74) + books(210, 22, 70) + `<g transform="translate(160 30)" stroke="#95762F" stroke-width="2" fill="none"><path d="M0 0 V26 M-14 6 H14"/><path d="M-14 6 L-20 18 H-8 Z M14 6 L8 18 H20 Z" fill="#E9D9AE"/></g>`;
      case 'textos': return books(40, 22, 64) + screen(204, 24, 72, 42, 4);
      case 'piezas': { let s = ''; ['#1A3867', '#95762F', '#FFFFFF', '#2B5297', '#E9D9AE'].forEach((c, i) => s += `<rect x="${42 + i * 15}" y="28" width="12" height="34" fill="${c}" stroke="#C9D6EA"/>`); return s + `<rect x="206" y="22" width="68" height="50" rx="2" fill="#FFFFFF" stroke="#95762F"/><circle cx="240" cy="42" r="12" fill="#C9D6EA"/><rect x="216" y="58" width="48" height="5" fill="#1A3867"/>`; }
    }
    return '';
  }
  function roomSvg(k) {
    const a = AGENTS[k], working = !!office.status[k];
    const rug = k === 'entrada' ? '#C9A54C' : a.rug;
    let floor = '';
    for (let i = 1; i < 10; i++) floor += `<line x1="${24 + i * 27.2}" y1="96" x2="${4 + i * 31.2}" y2="216" stroke="#CDAE7E" stroke-width="1"/>`;
    let people;
    if (k === 'entrada') {
      people = `<polygon points="96,128 230,128 240,140 86,140" fill="#FFFFFF"/><rect x="86" y="140" width="154" height="30" fill="#E3E9F3"/><rect x="86" y="140" width="154" height="5" fill="#95762F"/>
        <rect x="120" y="116" width="26" height="14" rx="2" fill="#FFFFFF" stroke="#C9D6EA"/><rect x="150" y="112" width="26" height="18" rx="2" fill="#FFFFFF" stroke="#C9D6EA"/><path d="M150 112 L163 122 L176 112" stroke="#95762F" fill="none"/>`;
    } else {
      people = `<rect x="134" y="92" width="32" height="38" rx="7" fill="#2B5297"/>
        <g class="avatar ${working ? 'working' : ''}"><g class="bob"><rect x="138" y="96" width="24" height="34" rx="10" fill="${a.shirt}"/><circle cx="150" cy="88" r="10" fill="#E9C6A1"/><path d="M139.6 87 a10.4 10.4 0 0 1 20.8 0 q-10.4 -5.5 -20.8 0z" fill="${a.hair}"/></g></g>
        <polygon points="112,132 214,132 224,144 102,144" fill="#FFFFFF"/><rect x="102" y="144" width="122" height="24" fill="#E3E9F3"/><rect x="106" y="168" width="5" height="14" fill="#C9D6EA"/><rect x="215" y="168" width="5" height="14" fill="#C9D6EA"/>
        <rect x="176" y="106" width="38" height="25" rx="2" fill="#1C2742"/><rect x="179" y="109" width="32" height="19" rx="1" fill="${working ? '#3E6DB5' : '#24324F'}" class="${working ? 'glow' : ''}"/><rect x="192" y="131" width="6" height="3" fill="#1C2742"/>`;
    }
    const extra = k === 'piezas' ? `<polygon points="244,150 270,150 262,196 252,196" fill="#B39C66"/>` : `<rect x="236" y="168" width="44" height="22" rx="8" fill="#D9C690"/><rect x="236" y="160" width="44" height="12" rx="6" fill="#C9B68A"/>`;
    return `<svg viewBox="0 0 320 220" class="room-svg" aria-hidden="true">
      <rect x="0" y="0" width="320" height="220" rx="12" fill="#0E1D38"/>
      <polygon points="24,10 296,10 296,96 24,96" fill="#E4EBF6"/>
      <polygon points="4,4 24,10 24,96 4,216" fill="#C2D0E6"/><polygon points="316,4 296,10 296,96 316,216" fill="#C2D0E6"/>
      <polygon points="24,96 296,96 316,216 4,216" fill="#E6D0A8"/>${floor}
      <line x1="24" y1="96" x2="296" y2="96" stroke="#B89A6A" stroke-width="2"/>
      ${wallDecor(k)}
      <ellipse cx="160" cy="176" rx="104" ry="30" fill="${rug}" opacity=".6"/>${extra}
      <rect x="28" y="168" width="18" height="16" rx="2" fill="#C9B68A"/><circle cx="37" cy="158" r="12" fill="#3C8D5A"/><circle cx="31" cy="150" r="7" fill="#4FA66D"/>
      ${people}
    </svg>`;
  }
  function roomCount(k) {
    if (k === 'entrada') return 0;
    let n = office.pending.filter(i => i.agent === k).length;
    if (k === 'peticiones' && office.work.peticiones.step === 2) n++;
    if (k === 'bandeja' && office.inbox) n += (office.inbox.derechos || []).length;
    return n;
  }
  function roomHtml(k) {
    const a = AGENTS[k], isE = k === 'entrada';
    const act = office.activity[k], fl = office.flash[k] && Date.now() - office.flash[k].t < 9000 ? office.flash[k] : null;
    const st = isE ? 'libre' : agentStatus(k), n = roomCount(k);
    let bubble = '';
    if (!isE && office.status[k] && act) bubble = `<div class="bubble"><div class="b-head"><span class="dot" style="background:${a.shirt}"></span>${esc(a.name)} <em>${esc(act.verb)}</em><time>${esc(ago(act.t))}</time></div>${esc(act.text)}</div>`;
    else if (fl) bubble = `<div class="done-card"><small>✓ LISTO · ${esc(a.name.toUpperCase())}</small><b>${esc(fl.title.replace(/^[^·]+·\s*/, '').slice(0, 48))}</b>${fl.sub ? `<span>${esc(fl.sub)}</span>` : ''}</div>`;
    else if (k === 'peticiones' && office.work.peticiones.step === 2 && !office.status[k]) bubble = `<div class="bubble"><div class="b-head"><span class="dot" style="background:${a.shirt}"></span>Daniela <em>PREGUNTA</em></div>Tengo ${(office.work.peticiones.analysis?.preguntas || []).length} preguntas antes de redactar.</div>`;
    return `<div class="room ${office.open === k ? 'focus' : ''} ${office.open && office.open !== k ? 'dim' : ''}" data-room="${k}" tabindex="0" role="button" aria-label="${esc(ROOM_LABEL(k))}">
      ${roomSvg(k)}
      <span class="room-tag"><span class="dot" style="background:${isE ? BRAND.dorado : a.shirt}"></span>${esc(ROOM_LABEL(k))}</span>
      ${n ? `<span class="room-count">${n}</span>` : ''}
      ${isE ? `<span class="room-pill entrada-pill">Enviar al equipo</span>` : `<span class="room-pill"><span class="dot" style="background:${STATUS_DOT[st]}"></span>${esc(a.name)}${office.status[k] ? '<span class="working-bar"></span>' : ''}</span>`}
      ${bubble}
    </div>`;
  }

  // ---------------------------------------------------------------- Columnas laterales
  function teamHtml() {
    return Object.entries(AGENTS).map(([k, a]) => {
      const st = agentStatus(k), act = office.activity[k];
      const sub = office.status[k] && act ? `${act.verb.toLowerCase()} · ${act.text}` : st === 'pregunta' ? 'Tiene preguntas para ti' : st === 'aprobacion' ? 'Tiene algo listo para ti' : a.role;
      return `<button class="team-row ${office.open === k ? 'active' : ''}" data-agent="${k}">
        <span class="p-avatar sm" style="background:${a.shirt}">${esc(a.name[0])}</span>
        <span class="tr-main"><b>${esc(a.name)}</b><small>${esc(sub)}</small></span>
        <span class="tr-st" style="color:${STATUS_DOT[st]}"><span class="dot" style="background:${STATUS_DOT[st]}"></span>${STATUS_TXT[st]}</span>
      </button>`;
    }).join('');
  }
  function chatHtml() {
    const rows = office.log.slice(0, 8);
    return rows.length ? rows.map(e => `<div class="chat-row ${e.ok ? '' : 'err'}">
        <span class="p-avatar xs" style="background:${AGENTS[e.agent]?.shirt || BRAND.dorado}">${esc((AGENTS[e.agent]?.name || 'E')[0])}</span>
        <div><b>${esc(who(e.agent))}${e.to ? ' → ' + esc(who(e.to)) : ''}</b><time>${esc(hhmm(e.t))}</time><p>${esc(e.text)}</p></div></div>`).join('')
      : '<p class="sub">Aquí verás cómo se pasan el trabajo entre ellos.</p>';
  }
  function forYouItems() {
    const items = [], today = todayStr(), tomorrow = addDays(today, 1);
    office.pending.forEach(i => items.push({ k: i.agent, big: AGENTS[i.agent].role, title: i.title, sub: `${i.project || ''} · ${ago(i.date)}`, ok: true, repo: i.id }));
    if (office.work.peticiones.step === 2) items.push({ k: 'peticiones', big: 'Daniela pregunta', title: 'Responde sus dudas para generar el borrador', ok: true, open: 'peticiones' });
    const ib = office.inbox;
    if (ib) {
      const ders = (ib.derechos || []).filter(d => d.vence);
      const next = ders.sort((a, b) => a.vence.localeCompare(b.vence))[0];
      if ((ib.derechos || []).length) items.push({ k: 'bandeja', big: `${ib.derechos.length} ${ib.derechos.length === 1 ? 'derecho de petición' : 'derechos de petición'}`, title: 'sin leer en tu correo', sub: next ? `El más próximo vence ${fmtDate(next.vence)}` : '', urgent: next && next.vence <= addBusinessDays(today, 3), open: 'bandeja' });
      const cit = (ib.citaciones || []).filter(c => c.fecha === today || c.fecha === tomorrow);
      if (cit.length) items.push({ k: 'bandeja', big: `${cit.length} ${cit.length === 1 ? 'citación' : 'citaciones'}`, title: cit[0].asunto, sub: cit[0].fecha === today ? 'Hoy' + (cit[0].hora ? ' ' + cit[0].hora : '') : 'Mañana', urgent: cit[0].fecha === today, open: 'bandeja' });
    }
    const overdue = tasks.filter(t => t.status !== 'done' && t.due && t.due < today);
    if (overdue.length) items.push({ k: null, big: `${overdue.length} ${overdue.length === 1 ? 'tarea vencida' : 'tareas vencidas'}`, title: overdue[0].title, urgent: true, tareas: true });
    const dueToday = tasks.filter(t => t.status !== 'done' && t.due === today);
    if (dueToday.length) items.push({ k: null, big: `${dueToday.length} para hoy`, title: dueToday[0].title, sub: dueToday[0].time ? dueToday[0].time : '', tareas: true });
    return items;
  }
  function forYouHtml() {
    const items = forYouItems();
    return items.length ? items.map((it, i) => `<button class="fy ${it.urgent ? 'urgent' : ''}" data-fy="${i}">
        <span class="p-avatar sm" style="background:${it.k ? AGENTS[it.k].shirt : BRAND.dorado}">${esc(it.k ? AGENTS[it.k].name[0] : '✓')}</span>
        <span class="fy-main"><b>${esc(it.big)}</b><small>${esc(it.title || '')}</small>${it.sub ? `<em>${esc(it.sub)}</em>` : ''}</span>
        ${it.ok ? '<span class="tu-ok">TU OK</span>' : it.urgent ? '<span class="tu-ok red">URGENTE</span>' : ''}
      </button>`).join('') : '<p class="sub">Nada te espera. El equipo está al día.</p>';
  }
  function inboxCardHtml() {
    const ib = office.inbox;
    const body = ib ? `<p class="ib-sum">${esc(ib.resumen || '')}</p>
        <div class="ib-chips">${(ib.grupos || []).slice(0, 6).map(g => `<span class="chip">${esc(g.tema)} · <b>${g.cantidad}</b></span>`).join('')}</div>
        <small class="sub">${ib.total || 0} sin leer · ${esc(ago(ib.at))}</small>`
      : '<p class="sub">Sofía puede resumirte los correos no leídos.</p>';
    return `${body}
      <div class="toolbar" style="margin-top:8px"><button class="btn btn-gold btn-sm" id="ibRefresh" ${office.status.bandeja ? 'disabled' : ''}>${office.status.bandeja ? 'Leyendo…' : ib ? 'Actualizar' : 'Resumir mi bandeja'}</button><button class="btn btn-ghost btn-sm" id="ibOpen">Ver detalle</button></div>
      <form id="findMini" class="find-mini"><input name="q" placeholder="¿Buscas un correo? Escribe lo que recuerdes" aria-label="Buscar un correo"><button class="btn btn-primary btn-sm">Buscar</button></form>`;
  }
  function statsHtml() {
    const open = tasks.filter(t => t.status !== 'done'), today = todayStr();
    return `<div class="stat-card"><b>${open.length}</b><small>tareas pendientes</small></div>
      <div class="stat-card"><b>${open.filter(t => t.due && t.due <= today).length}</b><small>para hoy o vencidas</small></div>
      <div class="stat-card ${office.pending.length ? 'accent' : ''}"><b>${office.pending.length}</b><small>esperan tu OK</small></div>`;
  }

  views.agencia = () => `
    <div class="office2">
      <header class="o-head">
        <div><h1>La oficina</h1><p class="sub">Cinco agentes, cada uno en lo suyo. Solo trabajan cuando les envías algo; lo que necesita tu aprobación queda en «Para ti».</p></div>
        <div class="o-head-actions"><button class="btn btn-ghost btn-sm" id="goRepo">🗂️ Entregables</button>
          <div class="hud-card live ${live() ? 'on' : ''}"><span class="live-dot"></span>${live() ? 'EN VIVO · IA real' : HOST_FRAME ? 'Conectando IA…' : 'Falta la clave de Claude (⚙ Ajustes)'}</div></div>
      </header>
      <div class="o-grid">
        <aside class="o-left">
          <section class="o-card"><h3>Tu equipo <span>${Object.keys(AGENTS).length}</span></h3><div id="team"></div></section>
          <section class="o-card"><h3>Charla del equipo</h3><div id="talk"></div></section>
        </aside>
        <section class="o-center">
          <div class="stage2" id="stage"><div class="o-banner" id="banner" hidden></div><div class="rooms" id="rooms"></div></div>
          <div class="o-hint">Toca una sala para trabajar con su agente. La Entrada sirve para enviarle algo al equipo.</div>
        </section>
        <aside class="o-right">
          <section class="o-stats" id="stats"></section>
          <section class="o-card"><h3>✓ Para ti</h3><div id="foryou"></div></section>
          <section class="o-card"><h3>✉️ Tu bandeja</h3><div id="inboxCard"></div></section>
        </aside>
      </div>
      <aside class="agent-panel" id="panel" hidden></aside>
    </div>`;

  function renderBanner() {
    const el = $('#banner'); if (!el) return;
    const b = office.banner;
    if (b && Date.now() - b.t < 6000) { el.hidden = false; el.textContent = b.text; } else el.hidden = true;
  }
  function renderRooms() {
    const el = $('#rooms'); if (!el) return;
    el.innerHTML = ROOM_ORDER.map(roomHtml).join('');
    el.querySelectorAll('[data-room]').forEach(r => {
      const go = () => openAgent(r.dataset.room === 'entrada' ? 'coordinacion' : r.dataset.room, true);
      r.onclick = go; r.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } };
    });
  }
  function renderOfficeSide() {
    if (!isOfficeView()) return;
    const set = (id, html) => { const e = $(id); if (e) e.innerHTML = html; };
    set('#team', teamHtml()); set('#talk', chatHtml()); set('#stats', statsHtml()); set('#foryou', forYouHtml());
    const ic = $('#inboxCard'); if (ic && !(ic.contains(document.activeElement) && document.activeElement.tagName === 'INPUT')) { ic.innerHTML = inboxCardHtml(); bindInboxCard(); }
    document.querySelectorAll('#team [data-agent]').forEach(b => b.onclick = () => openAgent(b.dataset.agent, true));
    const items = forYouItems();
    document.querySelectorAll('#foryou [data-fy]').forEach(b => b.onclick = async () => {
      const it = items[Number(b.dataset.fy)];
      if (it.tareas) return setView('tareas');
      if (it.repo) { const item = await repo.get(it.repo); if (item) openRepoItem(item, () => { loadPending().then(refreshOffice); }); return; }
      openAgent(it.open, true);
    });
    const gr = $('#goRepo'); if (gr) gr.onclick = () => setView('repo');
  }
  function bindInboxCard() {
    const r = $('#ibRefresh'); if (r) r.onclick = () => runInboxSummary(false);
    const o = $('#ibOpen'); if (o) o.onclick = () => openAgent('bandeja', true);
    const f = $('#findMini'); if (f) f.onsubmit = e => { e.preventDefault(); const q = f.q.value.trim(); if (!q) return; office.work.bandeja.query = q; openAgent('bandeja', true); findEmail(q); };
  }
  function renderOffice() { renderRooms(); renderOfficeSide(); renderBanner(); }
  function renderScene() { if (isOfficeView()) renderOffice(); }
  const renderLog = () => renderOfficeSide();
  function refreshOffice() {
    renderBell();
    if (!isOfficeView()) return;
    if (ui.view === 'inicio') { renderHero(); const sp = $('#strip'); if (sp) sp.innerHTML = stripHtml(); renderHomeTasks(); renderVoice(); } else renderOffice();
    const p = $('#panel'); if (office.open && !(p && p.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName))) renderPanel();
  }
  function flyBetween(from, to) {
    if (!isOfficeView()) return;
    const a = document.querySelector(`[data-room="${from}"]`), b = document.querySelector(`[data-room="${to}"]`);
    if (!a || !b || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
    const f = document.createElement('div'); f.className = 'flyer'; f.textContent = '📄';
    f.style.left = (ra.left + ra.width / 2) + 'px'; f.style.top = (ra.top + ra.height / 2) + 'px';
    document.body.appendChild(f);
    requestAnimationFrame(() => requestAnimationFrame(() => { f.style.transform = `translate(${rb.left - ra.left}px, ${rb.top - ra.top}px) scale(1.1)`; }));
    setTimeout(() => f.remove(), 1300);
  }

  // ---------------------------------------------------------------- Panel del agente
  function openAgent(k, force = false, tab) {
    office.open = !force && office.open === k ? null : k;
    const pend = pendingActs(k);
    office.tab = tab || (pend.length ? 'actividades' : 'trabajo'); office.actId = !tab && pend.length ? pend[0].id : null;
    if (office.size === 'min') office.size = 'normal';
    renderOffice(); renderPanel();
    const p = $('#panel'); if (p && !p.hidden && innerWidth < 760) p.scrollTop = 0;
  }
  function renderPanel() {
    const panel = $('#panel'); if (!panel) return;
    const k = office.open;
    if (!k) { panel.hidden = true; return; }
    const a = AGENTS[k], st = agentStatus(k);
    panel.hidden = false;
    panel.className = `agent-panel size-${office.size}`;
    panel.style.width = office.size === 'normal' && innerWidth > 760 ? office.width + 'px' : '';
    if (office.tab === 'perfil') office.tab = 'proyecto';
    const np = pendingActs(k).length;
    const tabs = [['trabajo', 'Trabajo'], ['actividades', `Actividades${np ? ` <span class="ptab-n">${np}</span>` : ''}`], ['proyecto', 'Proyecto'], ['historial', 'Entregas']].map(([t, l]) => `<button class="ptab ${office.tab === t ? 'active' : ''}" data-tab="${t}">${l}</button>`).join('');
    let body = '';
    if (office.tab === 'proyecto') body = projTabHtml(k);
    else if (office.tab === 'actividades') body = actsTabHtml(k);
    else if (office.tab === 'historial') {
      body = '<div id="histList"><div class="empty">Cargando…</div></div>';
    } else body = WORK[k].html();
    panel.innerHTML = `
      <header>
        <div class="p-avatar face" style="background:${a.shirt}">${faceSvg(k)}</div>
        <div><strong>${esc(a.name)}</strong><small>${esc(a.role)}</small>
          <span class="p-status"><span class="dot" style="background:${STATUS_DOT[st]}"></span>${STATUS_TXT[st]}</span></div>
        <div class="p-win">
          <button class="win-btn" data-win="min" title="${office.size === 'min' ? 'Abrir' : 'Minimizar'}" aria-label="${office.size === 'min' ? 'Abrir' : 'Minimizar'}">${office.size === 'min' ? '▴' : '—'}</button>
          <button class="win-btn" data-win="max" title="${office.size === 'max' ? 'Reducir' : 'Agrandar'}" aria-label="${office.size === 'max' ? 'Reducir' : 'Agrandar'}">${office.size === 'max' ? '⤡' : '⤢'}</button>
          <button class="p-close" aria-label="Cerrar">×</button>
        </div>
      </header>
      ${office.size === 'normal' ? '<div class="p-resize" title="Arrastra para cambiar el ancho"></div>' : ''}
      <nav class="ptabs">${tabs}</nav>
      <div class="p-body workspace">${body}</div>`;
    panel.querySelector('.p-close').onclick = () => { office.open = null; office.size = 'normal'; renderPanel(); renderOffice(); };
    panel.querySelectorAll('[data-win]').forEach(b => b.onclick = e => { e.stopPropagation(); setPanelSize(b.dataset.win === 'min' ? (office.size === 'min' ? 'normal' : 'min') : (office.size === 'max' ? 'normal' : 'max')); });
    panel.querySelector('header').onclick = e => { if (office.size === 'min' && !e.target.closest('button')) setPanelSize('normal'); };
    const rz = panel.querySelector('.p-resize');
    if (rz) rz.onpointerdown = e => {
      e.preventDefault(); rz.setPointerCapture(e.pointerId);
      const right = innerWidth - panel.getBoundingClientRect().right;
      rz.onpointermove = ev => { office.width = Math.max(360, Math.min(innerWidth - right - 40, innerWidth - right - ev.clientX)); panel.style.width = office.width + 'px'; };
      rz.onpointerup = () => { rz.onpointermove = null; store.set('panel.width', office.width); };
    };
    bindMics(panel);
    panel.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { office.tab = b.dataset.tab; office.actId = null; renderPanel(); });
    if (office.tab === 'trabajo') WORK[k].bind(panel);
    if (office.tab === 'actividades') bindActs(panel, k);
    if (office.tab === 'proyecto') bindProj(panel, k);
    if (office.tab === 'historial') repo.all().then(list => {
      const mine = list.filter(i => i.agent === k).slice(0, 30), el = $('#histList', panel); if (!el) return;
      el.innerHTML = mine.length ? mine.map(i => `<button class="repo-row hist" data-item="${esc(i.id)}"><div><b>${esc(i.title)}</b><small>${esc(i.project || '')} · ${esc(new Date(i.date).toLocaleDateString('es-CO', { timeZone: TZ }))}</small></div><span class="chip ${i.status === 'aprobado' ? 'green' : 'gold'}">${i.status === 'aprobado' ? 'Aprobado' : 'Borrador'}</span></button>`).join('') : '<div class="empty">Aún no ha entregado nada.</div>';
      el.querySelectorAll('[data-item]').forEach(b => b.onclick = () => openRepoItem(mine.find(i => i.id === b.dataset.item), () => { loadPending().then(refreshOffice); }));
    }).catch(() => {});
  }

  function setPanelSize(sz) { office.size = sz; renderPanel(); }
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && office.size === 'max' && isOfficeView() && !$('#taskDialog').open && !$('#viewDialog').open) setPanelSize('normal'); });

  // ---- Responder con voz: dictado del navegador o, si no está permitido, el micrófono del teclado.
  const micBtn = (name, label = '🎤 Responder con voz') => `<button type="button" class="mic-btn" data-mic="${name}">${label}</button>`;
  let rec = null;
  function micTip(btn) {
    let tip = btn.parentElement.querySelector('.mic-tip');
    if (!tip) { tip = document.createElement('div'); tip.className = 'mic-tip'; btn.insertAdjacentElement('afterend', tip); }
    tip.innerHTML = 'Aquí el navegador no permite usar el micrófono directamente. Usa el dictado de tu teclado: en el celular toca <b>🎤 en el teclado</b>; en Windows presiona <b>Win + H</b>; en Mac, la tecla <b>Fn dos veces</b>. Lo que dictes queda escrito y Daniela lo analiza.';
  }
  function bindMics(panel) {
    panel.querySelectorAll('[data-mic]').forEach(btn => btn.onclick = () => {
      const ta = panel.querySelector(`[name="${btn.dataset.mic}"]`); if (!ta) return;
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (rec) { rec.stop(); return; }
      ta.focus();
      if (!SR || HOST_FRAME) return micTip(btn); // en claude.ai el micrófono no está habilitado para la página
      const base = ta.value ? ta.value.replace(/\s*$/, ' ') : '';
      let finalText = '';
      rec = new SR(); rec.lang = 'es-CO'; rec.continuous = true; rec.interimResults = true;
      btn.classList.add('rec'); btn.textContent = '● Escuchando… toca para terminar';
      rec.onresult = ev => { let interim = ''; for (let i = ev.resultIndex; i < ev.results.length; i++) { const r = ev.results[i]; if (r.isFinal) finalText += r[0].transcript + ' '; else interim += r[0].transcript; } ta.value = base + finalText + interim; };
      rec.onerror = ev => { if (['not-allowed', 'service-not-allowed', 'audio-capture', 'network'].includes(ev.error)) micTip(btn); };
      rec.onend = () => { rec = null; btn.classList.remove('rec'); btn.textContent = '🎤 Responder con voz'; ta.value = (base + finalText).trim(); ta.dispatchEvent(new Event('input')); };
      try { rec.start(); } catch { rec = null; btn.classList.remove('rec'); micTip(btn); }
    });
  }

  // Ejecuta un trabajo de un agente: estado, burbuja, registro, repositorio y "Para ti".
  async function work(k, { verb, text, project, title, fn, saveAs = 'text', taskId = null, focus = true }) {
    if (office.status[k]) { toast(`${AGENTS[k].name} ya está trabajando.`); return null; }
    office.status[k] = 'trabajando'; office.activity[k] = { verb, text, t: Date.now() };
    if (ui.view === 'bandeja') renderView();
    // Mientras un agente trabaja, su ventana se abre en grande.
    if (focus && isOfficeView() && k !== 'coordinacion') { const ra = office.runAct && office.runAct[k]; office.open = k; office.tab = ra ? 'actividades' : 'trabajo'; if (ra) office.actId = ra; office.size = 'max'; renderPanel(); }
    refreshOffice();
    let out = null;
    try {
      out = await fn();
      if (saveAs) {
        const item = { id: uid(), date: Date.now(), agent: k, project: project || 'General / AGI', type: saveAs, title, content: out, status: 'borrador', taskId };
        const saved = await repo.put(item).catch(e => { toast('No se guardó en Entregables: ' + (e?.message || e)); return null; });
        if (saved && !HOST.db) office.pending.unshift({ ...item, ...saved });
        office.lastRepo = { ...(office.lastRepo || {}), [k]: item.id };
        logEvent(k, `Listo: «${title}». Espera tu aprobación`, true, 'vos');
        office.flash[k] = { title, sub: 'Espera tu OK', t: Date.now() };
        setTimeout(refreshOffice, 9500);
      }
    } catch (e) {
      logEvent(k, `No pude terminar «${title}»: ${e?.message || e}`, false, 'vos');
      toast('⚠️ ' + (e?.message || e));
    }
    delete office.status[k];
    refreshOffice();
    return out;
  }

  function resultBox(k, r) {
    if (!r) return '';
    return `<h4>Resultado</h4>${r.type === 'image' ? `<img class="result-img" src="${r.content}" alt="Pieza informativa generada">` : `<div class="output">${esc(r.content)}</div>`}
      <div class="toolbar" style="margin-top:8px">
        ${r.type === 'image' ? '<button class="btn btn-gold btn-sm" data-r="down">⬇️ Descargar PNG</button>' : '<button class="btn btn-gold btn-sm" data-r="copy">Copiar</button><button class="btn btn-ghost btn-sm" data-r="down">⬇️ .txt</button>'}
        <button class="btn btn-ghost btn-sm" data-r="ok">✓ Aprobar</button><button class="btn btn-ghost btn-sm" data-r="clear">Limpiar</button>
      </div>`;
  }
  function bindResult(k, panel, r, filename) {
    panel.querySelectorAll('[data-r]').forEach(b => b.onclick = async () => {
      const act = b.dataset.r;
      if (act === 'copy') navigator.clipboard.writeText(r.content).then(() => toast('Copiado.'), () => toast('Selecciona el texto y cópialo.'));
      if (act === 'down') saveFile(filename + (r.type === 'image' ? '.png' : '.txt'), r.type === 'image' ? dataUrlToBlob(r.content) : r.content);
      if (act === 'ok') { if (r.repoId) { await approveItem({ id: r.repoId, agent: k, title: r.title }); await loadPending(); refreshOffice(); } b.textContent = '✓ Aprobado'; b.disabled = true; }
      if (act === 'clear') { office.work[k].result = null; renderPanel(); }
    });
  }

  // ---------------------------------------------------------------- Agentes como proyectos (v11)
  // Cada agente tiene instrucciones y conocimiento propios, entrevista antes de actuar, propone un plan
  // y solo ejecuta cuando le das «Proceder». Todo queda en su historial de actividades.
  const agentProj = store.get('agentProj', {});
  function saveAgentProj() { store.set('agentProj', agentProj); if (HOST.db) HOST.db.doc('meta/agentes').set(JSON.parse(JSON.stringify(agentProj))).catch(dbFail); }
  function projCtx(k) {
    const P = agentProj[k] || {}; let s = '';
    if ((P.instr || '').trim()) s += `\n\nINSTRUCCIONES DEL PROYECTO (las fijó ${firstName()}; síguelas siempre, sin saltarte las reglas anteriores sobre datos personales y sobre no inventar):\n${P.instr.trim()}`;
    let budget = 20000;
    const docs = (P.docs || []).map(d => { const t = (d.text || '').slice(0, Math.min(8000, budget)); budget -= t.length; return t ? `### ${d.name}\n${t}` : ''; }).filter(Boolean);
    if (docs.length) s += `\n\nCONOCIMIENTO DEL PROYECTO (documentos de referencia que te dio ${firstName()}; úsalos como guía de forma y contenido, nunca copies datos personales):\n${docs.join('\n\n')}`;
    return s;
  }
  const AGENT_ROLE = {
    coordinacion: 'Eres Valeria, coordinadora del equipo de la Coordinación de Proyectos de Alianza Grupo Inmobiliario (administración de propiedad horizontal en Colombia).',
    piezas: 'Eres Mateo, diseñador de piezas informativas (flyers para WhatsApp y cartelera) de Alianza Grupo Inmobiliario, administración de propiedad horizontal en Colombia. Usas siempre los colores y el diseño de Alianza y los logos originales.',
    textos: 'Eres Tomás, corrector de textos de Alianza Grupo Inmobiliario (administración de propiedad horizontal en Colombia). Revisas redacción, coherencia, cohesión y ortografía conservando el sentido, los datos y las cifras.',
    peticiones: 'Eres Daniela, asesora de la Coordinación de Proyectos de Alianza Grupo Inmobiliario para derechos de petición. Nunca usas nombres ni datos personales de propietarios y nunca inventas cifras, fechas ni decisiones.',
    bandeja: 'Eres Sofía, de la Coordinación de Proyectos de Alianza Grupo Inmobiliario. Solo LEES correos: nunca envías, respondes, archivas ni modificas nada.'
  };
  const FALLBACK_Q = {
    piezas: [{ pregunta: '¿Cuál es el dato clave que debe resaltar la pieza?', motivo: 'Para que sea lo primero que se lea en el celular.', opciones: ['La fecha y la hora', 'El lugar', 'Lo que deben hacer los residentes'] },
      { pregunta: '¿Por dónde se va a compartir?', motivo: 'Cambia el tamaño del texto y el tono.', opciones: ['WhatsApp', 'Cartelera', 'Correo'] },
      { pregunta: '¿Qué tono prefieres?', motivo: '', opciones: ['Informativo', 'Urgente', 'Cordial'] }],
    textos: [{ pregunta: '¿Para quién es el texto?', motivo: 'Ajusta el nivel de formalidad.', opciones: ['Propietarios', 'Constructora', 'Jefatura', 'Proveedor'] },
      { pregunta: '¿Qué quieres que ajuste?', motivo: 'Para no cambiar más de lo que pides.', opciones: ['Solo ortografía', 'Redacción y claridad', 'Más formal', 'Más corto'] },
      { pregunta: '¿Por dónde se va a enviar?', motivo: '', opciones: ['WhatsApp', 'Correo', 'Carta impresa'] }],
    bandeja: [{ pregunta: '¿Qué correo buscas: remitente, asunto o tema?', motivo: 'Para armar la búsqueda exacta.', opciones: [] },
      { pregunta: '¿De qué fechas aproximadas?', motivo: '', opciones: ['Esta semana', 'Este mes', 'Cualquier fecha'] }],
    peticiones: [], coordinacion: []
  };
  const FALLBACK_STEPS = {
    piezas: ['Redactar un título corto y el texto clave', 'Componer la pieza con la plantilla y los logos de Alianza', 'Dejarla en Entregables para tu aprobación'],
    textos: ['Revisar redacción, coherencia, cohesión y ortografía', 'Conservar datos, cifras y nombres', 'Entregarte solo el texto ajustado'],
    peticiones: ['Responder de fondo cada punto, en orden', 'Marcar como [PENDIENTE] lo que no tenga soporte', 'Dejar el borrador en Entregables para tu revisión'],
    bandeja: ['Buscar en Gmail en solo lectura', 'Mostrarte los correos encontrados'], coordinacion: []
  };
  const ACT_ST = {
    preguntas: { label: 'Te pregunta', color: '#8A5A00', bg: '#FBEFD5' }, plan: { label: 'Plan por aprobar', color: '#6E5520', bg: '#F5EEDB' },
    curso: { label: 'En curso', color: '#1A3867', bg: '#E3ECF8' }, hecha: { label: 'Realizada', color: '#1E6B42', bg: '#D9F0E3' },
    error: { label: 'Con error', color: '#B3261E', bg: '#FBE9E7' }, cancelada: { label: 'Cancelada', color: '#5B6475', bg: '#ECEFF4' }
  };
  let acts = store.get('acts', []);
  const actMem = new Map(); // adjuntos pesados (imágenes) solo en memoria
  const actLite = a => { const { loading, ...x } = a; x.payload = { ...(a.payload || {}) }; delete x.payload.refImages; ['text', 'info', 'refText'].forEach(f => { if (typeof x.payload[f] === 'string') x.payload[f] = x.payload[f].slice(0, 40000); }); if (x.result) { x.result = { ...x.result }; delete x.result.img; if (x.result.text) x.result.text = x.result.text.slice(0, 30000); } return x; };
  function saveAct(a) {
    a.updated = Date.now(); acts = acts.slice(0, 300); store.set('acts', acts.map(actLite));
    if (HOST.db && a) HOST.db.collection('actividades').doc(a.id).set(JSON.parse(JSON.stringify(actLite(a)))).catch(dbFail);
  }
  const actOf = id => acts.find(a => a.id === id);
  const pendingActs = k => acts.filter(a => a.agent === k && (a.status === 'preguntas' || a.status === 'plan'));
  function newAct(k, { instr, project = '', payload = {}, from = 'directo', taskId = null, status = 'preguntas' }) {
    const a = { id: uid(), agent: k, created: Date.now(), updated: Date.now(), status, instr: (instr || '').trim(), project, payload, from, taskId, qa: [], qi: 0, plan: null, result: null, ajustes: [] };
    if (payload.refImages) actMem.set(a.id, { refImages: payload.refImages });
    acts.unshift(a); saveAct(a); return a;
  }
  // Registra algo que el agente ya hizo sin entrevista (Sofía lee, Valeria reparte).
  function logAct(k, instr, resultText, project = '', from = 'directo') { const a = newAct(k, { instr, project, from, status: 'hecha' }); a.result = { type: 'text', text: resultText, title: instr.slice(0, 70) }; saveAct(a); return a; }
  function showAct(a) { office.open = a.agent; office.tab = 'actividades'; office.actId = a.id; if (office.size === 'min') office.size = 'normal'; renderPanel(); refreshOffice(); }
  function rerenderAct(a) { if (office.open === a.agent && office.tab === 'actividades') renderPanel(); refreshOffice(); }
  const actMaterial = a => { const p = a.payload || {}; return [p.titulo && 'Título sugerido: ' + p.titulo, p.info && p.info !== a.instr && 'Información: ' + p.info, p.text && 'TEXTO A TRABAJAR:\n' + p.text.slice(0, 12000), p.refText && 'Referencia:\n' + p.refText.slice(0, 4000), p.notes && 'Indicaciones: ' + p.notes].filter(Boolean).join('\n\n'); };

  async function startActivity(k, opts) {
    const a = newAct(k, opts);
    logEvent(k, `Recibí: «${a.instr.slice(0, 60)}». Antes de empezar te haré unas preguntas`, true, 'vos');
    a.loading = 'preguntas'; showAct(a);
    await askQuestions(a);
    return a;
  }
  async function askQuestions(a) {
    const k = a.agent; a.loading = 'preguntas'; rerenderAct(a);
    let j = null;
    if (hasClaude()) {
      const raw = await work(k, { verb: 'PREPARA', text: 'sus preguntas', title: 'Preguntas', saveAs: null, focus: false, fn: () => askClaude(`${AGENT_ROLE[k]}${projCtx(k)}

TAREA AHORA: ${firstName()} te dio una instrucción. ANTES de hacer nada, entrevístalo para no suponer ni inventar. Identifica solo lo que falta o es ambiguo (alcance, datos, fechas, cifras, destinatario, canal, tono, formato, extensión, lo que NO debes hacer). Haz entre 2 y 5 preguntas concretas, de la más importante a la menos importante. Si una pregunta tiene respuestas típicas, sugiere hasta 4 opciones cortas. No preguntes lo que ya está claro en la instrucción o en el material.
Responde SOLO JSON: {"entendido":"una frase con lo que entendiste","preguntas":[{"pregunta":"...","motivo":"por qué la necesito","opciones":["..."]}]}`, `INSTRUCCIÓN: ${a.instr}\nPROYECTO: ${a.project || 'sin definir'}\n\n${actMaterial(a)}`) });
      try { j = parseJson(raw || ''); } catch { j = null; }
    }
    const qs = (j && Array.isArray(j.preguntas) && j.preguntas.length ? j.preguntas : FALLBACK_Q[k] || []).slice(0, 6);
    a.entendido = (j && j.entendido) || '';
    a.qa = qs.map(q => ({ q: String(q.pregunta || q.q || ''), why: String(q.motivo || ''), opts: (q.opciones || []).map(String).slice(0, 4), a: '' })).filter(x => x.q);
    a.qi = 0; delete a.loading;
    if (!a.qa.length) return makePlan(a);
    saveAct(a); rerenderAct(a);
  }
  async function makePlan(a, ajuste = '') {
    const k = a.agent; a.status = 'plan'; a.loading = 'plan'; saveAct(a); rerenderAct(a);
    const qa = a.qa.map(x => `P: ${x.q}\nR: ${x.a.trim() || '(sin respuesta)'}`).join('\n');
    let j = null;
    if (hasClaude()) {
      const raw = await work(k, { verb: 'PLANEA', text: a.instr.slice(0, 40), title: 'Plan', saveAs: null, focus: false, fn: () => askClaude(`${AGENT_ROLE[k]}${projCtx(k)}

TAREA AHORA: con la instrucción y las respuestas de ${firstName()}, arma tu plan ANTES de ejecutar. No inventes: lo que no se respondió queda como supuesto o como [PENDIENTE]. No agregues nada que no te pidieron.
Responde SOLO JSON: {"entendido":"qué vas a entregar, en una frase","pasos":["paso concreto"],"supuestos":["lo que asumirás"],"no_hare":["lo que NO harás porque no te lo pidieron"]}`, `INSTRUCCIÓN: ${a.instr}\nPROYECTO: ${a.project || 'sin definir'}\n\nRESPUESTAS:\n${qa || 'Sin preguntas.'}${a.ajustes.length ? '\n\nAJUSTES QUE PIDIÓ:\n- ' + a.ajustes.join('\n- ') : ''}${a.result?.text ? '\n\nRESULTADO ANTERIOR (para ajustar):\n' + a.result.text.slice(0, 6000) : ''}\n\n${actMaterial(a)}`) });
      try { j = parseJson(raw || ''); } catch { j = null; }
    }
    const unanswered = a.qa.filter(x => !x.a.trim()).map(x => 'Sin respuesta: ' + x.q);
    a.plan = j && Array.isArray(j.pasos) && j.pasos.length ? { entendido: j.entendido || a.instr, pasos: j.pasos.map(String), supuestos: (j.supuestos || []).map(String), no_hare: (j.no_hare || []).map(String) }
      : { entendido: a.entendido || a.instr, pasos: [...(a.ajustes.length ? ['Aplicar el ajuste: ' + a.ajustes[a.ajustes.length - 1]] : []), ...(FALLBACK_STEPS[k] || [])], supuestos: unanswered, no_hare: ['No envío, publico ni modifico nada sin tu aprobación'] };
    delete a.loading; saveAct(a); rerenderAct(a);
  }
  const briefOf = a => `ENCARGO CONFIRMADO CON ${firstName().toUpperCase()} (síguelo al pie de la letra; no agregues nada que no esté aquí):
Instrucción: ${a.instr}
${a.qa.length ? 'Respuestas a tus preguntas:\n' + a.qa.map(x => `- ${x.q} → ${x.a.trim() || '[sin respuesta: no lo supongas, márcalo como PENDIENTE si hace falta]'}`).join('\n') : ''}
${a.plan ? 'Plan aprobado:\n' + a.plan.pasos.map((p, i) => `${i + 1}. ${p}`).join('\n') + (a.plan.supuestos.length ? '\nSupuestos aceptados: ' + a.plan.supuestos.join('; ') : '') + (a.plan.no_hare.length ? '\nNO hagas: ' + a.plan.no_hare.join('; ') : '') : ''}${a.ajustes.length ? '\nAjustes pedidos: ' + a.ajustes.join('; ') : ''}`;
  const EXEC = {
    async piezas(a, brief) {
      const w = office.work.piezas, p = a.payload || {};
      Object.assign(w, { project: a.project || w.project || projects[0], info: p.info || a.instr, titulo: p.titulo || '', asIs: !!p.asIs, refText: p.refText || '', refImages: actMem.get(a.id)?.refImages || [], brief, taskId: a.taskId });
      if (p.useAI !== undefined) w.useAI = p.useAI; if (p.escena !== undefined) w.escena = p.escena;
      w.result = null; await runPieza(); w.brief = '';
      return w.result;
    },
    async textos(a, brief) {
      const w = office.work.textos, p = a.payload || {};
      Object.assign(w, { text: p.text || a.instr, notes: [p.notes, brief].filter(Boolean).join('\n\n'), taskId: a.taskId, result: null });
      await runTextos(); const r = w.result; w.notes = p.notes || ''; return r;
    },
    async peticiones() { const p = office.work.peticiones; p.result = null; await runPetDraft(); return p.result; },
    async bandeja(a) {
      const q = [a.instr, ...a.qa.map(x => x.a)].filter(Boolean).join(' · ');
      await findEmail(q, false); const f = office.work.bandeja.found || [];
      return { type: 'text', title: 'Correos encontrados', content: f.length ? f.map(r => `• ${r.subject} — ${r.from} · ${r.date}`).join('\n') : 'No encontré correos con esa descripción.' };
    }
  };
  async function proceedAct(a) {
    const k = a.agent;
    if (office.status[k]) return toast(`${AGENTS[k].name} está terminando otra cosa; intenta en un momento.`);
    a.status = 'curso'; saveAct(a); rerenderAct(a);
    logEvent(k, `Plan aprobado: empiezo «${a.instr.slice(0, 50)}»`, true, 'vos');
    let r = null;
    office.runAct = { ...(office.runAct || {}), [k]: a.id };
    try { r = await EXEC[k](a, briefOf(a)); } catch (e) { toast('⚠️ ' + (e?.message || e)); }
    delete office.runAct[k];
    if (r) { a.status = 'hecha'; a.result = { type: r.type, title: r.title, repoId: r.repoId || null, text: r.type === 'text' ? r.content : '' }; if (r.type === 'image') actMem.set(a.id, { ...(actMem.get(a.id) || {}), img: r.content }); }
    else a.status = 'error';
    saveAct(a); office.tab = 'actividades'; office.actId = a.id; rerenderAct(a);
  }

  // ---- Vista de actividades (lista e historial) dentro del panel del agente
  const fromTxt = { directo: 'Directo', valeria: 'Vía Valeria', voz: 'Dictado', tarea: 'Desde una tarea' };
  function actsListHtml(k) {
    const mine = acts.filter(a => a.agent === k);
    if (!mine.length) return `<div class="empty">Aún no hay actividades. Dale una instrucción en <b>Trabajo</b>${k !== 'coordinacion' ? ' o díctasela a Valeria' : ''}.</div>`;
    const row = a => `<button class="act-row" data-act="${esc(a.id)}"><span class="act-st" style="background:${ACT_ST[a.status].bg};color:${ACT_ST[a.status].color}">${ACT_ST[a.status].label}</span><span class="act-t"><b>${esc(a.instr.slice(0, 90) || 'Actividad')}</b><small>${esc([a.project, fromTxt[a.from] || '', ago(a.updated)].filter(Boolean).join(' · '))}</small></span><span aria-hidden="true">›</span></button>`;
    const g = (t, list) => list.length ? `<h4>${t} <span class="sub">(${list.length})</span></h4><div class="act-list">${list.map(row).join('')}</div>` : '';
    return g('Esperan tu respuesta', mine.filter(a => a.status === 'preguntas' || a.status === 'plan')) + g('En curso', mine.filter(a => a.status === 'curso')) + g('Realizadas', mine.filter(a => ['hecha', 'error', 'cancelada'].includes(a.status)).slice(0, 40));
  }
  function actDetailHtml(a) {
    const k = a.agent, st = ACT_ST[a.status];
    const head = `<button class="link-btn" data-actback>← Todas las actividades</button>
      <div class="act-head"><span class="act-st" style="background:${st.bg};color:${st.color}">${st.label}</span><small>${esc([a.project, fromTxt[a.from], new Date(a.created).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short', timeZone: TZ })].filter(Boolean).join(' · '))}</small></div>
      <div class="act-instr"><small>Tu instrucción</small><p>${esc(a.instr)}</p></div>`;
    if (a.loading) return head + `<div class="act-wait"><i class="typing"><b></b><b></b><b></b></i> ${a.loading === 'plan' ? `${esc(AGENTS[k].name)} está armando el plan…` : `${esc(AGENTS[k].name)} está leyendo tu instrucción y preparando sus preguntas…`}</div>`;
    const qaList = a.qa.length ? `<details class="act-qa" ${a.status === 'plan' ? '' : 'open'}><summary>Preguntas y respuestas (${a.qa.length})</summary><ol>${a.qa.map(x => `<li><b>${esc(x.q)}</b><span>${esc(x.a.trim() || 'Sin respuesta')}</span></li>`).join('')}</ol></details>` : '';
    if (a.status === 'preguntas' && a.native) return head + `<div class="notice">Daniela ya leyó el documento y te dejó sus preguntas en <b>Trabajo</b>. Cuando las respondas te muestra el plan aquí.</div><button class="btn btn-primary" data-acttab="trabajo">Ir a las preguntas</button>`;
    if (a.status === 'preguntas' && !a.qa.length) return head + `<div class="notice">Esta actividad quedó sin preguntas. Puedes ver el plan directamente.</div><button class="btn btn-primary" data-actplan>Ver el plan</button>`;
    if (a.status === 'preguntas') {
      const i = Math.min(a.qi, a.qa.length - 1), q = a.qa[i], last = i === a.qa.length - 1;
      return head + `${a.entendido ? `<p class="sub">Entendí: ${esc(a.entendido)}</p>` : ''}
        <div class="iv-card"><div class="iv-prog"><span>Pregunta ${i + 1} de ${a.qa.length}</span><span class="iv-dots">${a.qa.map((x, j) => `<i class="${j === i ? 'on' : x.a.trim() ? 'ok' : ''}"></i>`).join('')}</span></div>
          <p class="iv-q">${esc(q.q)}</p>${q.why ? `<small class="q-why">${esc(q.why)}</small>` : ''}
          ${q.opts.length ? `<div class="iv-opts">${q.opts.map((o, j) => `<button type="button" class="iv-opt ${q.a.trim() === o ? 'on' : ''}" data-opt="${j}">${esc(o)}</button>`).join('')}</div>` : ''}
          <textarea name="ivAns" rows="3" placeholder="${q.opts.length ? 'Elige una opción o escribe tu respuesta…' : 'Escribe o dicta tu respuesta…'}">${esc(q.a)}</textarea>${micBtn('ivAns')}
          <div class="iv-nav"><button type="button" class="btn btn-ghost btn-sm" data-iv="prev" ${i ? '' : 'disabled'}>← Anterior</button><span class="spacer"></span><button type="button" class="btn btn-ghost btn-sm" data-iv="skip">${last ? 'Omitir y ver plan' : 'Omitir'}</button><button type="button" class="btn btn-primary btn-sm" data-iv="next">${last ? 'Ver el plan →' : 'Siguiente →'}</button></div></div>
        <button type="button" class="link-btn danger" data-actcancel>Cancelar esta actividad</button>`;
    }
    const P = a.plan;
    const planHtml = P ? `<div class="plan-card"><h4>📋 Plan de ${esc(AGENTS[k].name)}</h4><p><b>${esc(P.entendido)}</b></p><ol>${P.pasos.map(p => `<li>${esc(p)}</li>`).join('')}</ol>
      ${P.supuestos.length ? `<h5>Supuestos</h5><ul>${P.supuestos.map(p => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}${P.no_hare.length ? `<h5>No haré</h5><ul class="no">${P.no_hare.map(p => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}</div>` : '';
    if (a.status === 'plan') return head + planHtml + qaList + `
      <div class="toolbar plan-act"><button class="btn btn-gold" data-actgo>✓ Proceder</button>${a.qa.length && !a.native ? '<button class="btn btn-ghost btn-sm" data-actq>← Volver a las preguntas</button>' : ''}<span class="spacer"></span><button type="button" class="link-btn danger" data-actcancel>Cancelar</button></div>
      <label class="adj">¿Algo no está bien? Pide un cambio al plan<textarea name="actAdj" rows="2" placeholder="Ej.: no menciones la multa; agrega que el horario es de 8 a 12"></textarea></label><button class="btn btn-ghost btn-sm" data-actadj>Ajustar el plan</button>`;
    if (a.status === 'curso') return head + `<div class="act-wait"><i class="typing"><b></b><b></b><b></b></i> ${esc(AGENTS[k].name)} está trabajando según el plan aprobado…</div>` + planHtml;
    const img = actMem.get(a.id)?.img;
    const res = a.result ? `<h4>Resultado</h4>${a.result.type === 'image' ? (img ? `<img class="result-img" src="${img}" alt="Pieza informativa">` : '<p class="sub">Pieza guardada en Entregables.</p>') : `<div class="output">${esc(a.result.text || '')}</div>`}
      <div class="toolbar" style="margin-top:8px">${a.result.type === 'text' && a.result.text ? '<button class="btn btn-gold btn-sm" data-actcopy>Copiar</button>' : ''}${a.result.repoId ? '<button class="btn btn-ghost btn-sm" data-actrepo>Abrir en Entregables</button>' : ''}</div>` : '';
    const adj = a.status !== 'cancelada' && EXEC[k] ? `<label class="adj">Retomar: pide un ajuste<textarea name="actAdj" rows="2" placeholder="Ej.: hazlo más corto; cambia el título"></textarea></label><button class="btn btn-ghost btn-sm" data-actadj>${a.status === 'error' ? 'Reintentar con este cambio' : 'Pedir ajuste'}</button>${a.status === 'error' ? ' <button class="btn btn-primary btn-sm" data-actgo>Reintentar</button>' : ''}` : '';
    return head + res + (a.status === 'error' ? '<div class="notice warn">No pude terminar. Revisa el aviso y reintenta.</div>' : '') + planHtml + qaList + adj;
  }
  function actsTabHtml(k) { const a = office.actId && actOf(office.actId); return a && a.agent === k ? actDetailHtml(a) : actsListHtml(k); }
  function bindActs(panel, k) {
    panel.querySelectorAll('[data-act]').forEach(b => b.onclick = () => { office.actId = b.dataset.act; renderPanel(); });
    const a = office.actId && actOf(office.actId); if (!a || a.agent !== k) return;
    const q = $('[data-actback]', panel); if (q) q.onclick = () => { office.actId = null; renderPanel(); };
    const tb = $('[data-acttab]', panel); if (tb) tb.onclick = () => { office.tab = tb.dataset.acttab; renderPanel(); };
    const cancel = $('[data-actcancel]', panel); if (cancel) cancel.onclick = () => confirmClick(cancel, '¿Seguro? Toca otra vez', () => { a.status = 'cancelada'; saveAct(a); renderPanel(); refreshOffice(); });
    const ta = $('[name="ivAns"]', panel);
    if (ta) {
      const cur = a.qa[Math.min(a.qi, a.qa.length - 1)];
      ta.oninput = () => { cur.a = ta.value; };
      panel.querySelectorAll('[data-opt]').forEach(o => o.onclick = () => { cur.a = cur.opts[+o.dataset.opt]; ta.value = cur.a; panel.querySelectorAll('[data-opt]').forEach(x => x.classList.toggle('on', x === o)); });
      ta.onkeydown = e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) panel.querySelector('[data-iv="next"]').click(); };
      panel.querySelectorAll('[data-iv]').forEach(b => b.onclick = () => {
        cur.a = ta.value; const d = b.dataset.iv;
        if (d === 'skip') cur.a = '';
        if (d === 'prev') a.qi = Math.max(0, a.qi - 1);
        else if (a.qi >= a.qa.length - 1) { saveAct(a); return makePlan(a); }
        else a.qi++;
        saveAct(a); renderPanel(); setTimeout(() => $('#panel [name="ivAns"]')?.focus(), 30);
      });
    }
    const vp = $('[data-actplan]', panel); if (vp) vp.onclick = () => makePlan(a);
    const go = $('[data-actgo]', panel); if (go) go.onclick = () => proceedAct(a);
    const back = $('[data-actq]', panel); if (back) back.onclick = () => { a.status = 'preguntas'; a.qi = 0; saveAct(a); renderPanel(); refreshOffice(); };
    const adj = $('[data-actadj]', panel); if (adj) adj.onclick = () => { const t = $('[name="actAdj"]', panel).value.trim(); if (!t) return toast('Escribe qué quieres cambiar.'); a.ajustes.push(t); saveAct(a); makePlan(a); };
    const cp = $('[data-actcopy]', panel); if (cp) cp.onclick = () => navigator.clipboard.writeText(a.result.text).then(() => toast('Copiado.'), () => toast('Selecciona el texto y cópialo.'));
    const rp = $('[data-actrepo]', panel); if (rp) rp.onclick = async () => { const list = await repo.all().catch(() => []); const it = list.find(i => i.id === a.result.repoId); if (it) openRepoItem(it, () => { loadPending().then(refreshOffice); }); else toast('No encontré el entregable.'); };
  }

  // ---- Pestaña Proyecto: instrucciones y conocimiento de cada agente
  function projTabHtml(k) {
    const a = AGENTS[k], P = agentProj[k] || {};
    return `<p class="bio">${esc(a.bio)}</p>
      <h4>Instrucciones del proyecto</h4><p class="sub" style="margin-top:0">Reglas que ${esc(a.name)} sigue en todas sus actividades: tono, formato, lo que nunca debe hacer.</p>
      <textarea name="pInstr" rows="6" placeholder="Ej.: Siempre firma «Administración». Nunca menciones multas. Usa frases cortas para WhatsApp.">${esc(P.instr || '')}</textarea>
      <button class="btn btn-primary btn-sm" data-psave style="margin-top:6px">Guardar instrucciones</button>
      <h4>Conocimiento</h4><p class="sub" style="margin-top:0">Plantillas, modelos o documentos de referencia que ${esc(a.name)} consulta siempre. Se guardan como texto y se les quitan correos, teléfonos, cédulas y nombres detectados.</p>
      ${(P.docs || []).length ? `<ul class="file-list">${P.docs.map((d, i) => `<li>📄 ${esc(d.name)} · ${(d.text || '').length.toLocaleString('es-CO')} caracteres<button type="button" class="link-btn" data-pdel="${i}">quitar</button></li>`).join('')}</ul>` : '<p class="sub">Aún no hay documentos.</p>'}
      <input type="file" name="pDoc" multiple accept=".pdf,.docx,.txt,.md,.csv,.xlsx,.xls">
      ${k === 'peticiones' ? refsHtml() : ''}
      <h4>Reglas fijas</h4><ul>${a.resp.map(r => `<li>${esc(r)}</li>`).join('')}</ul>
      <p class="sub">Antes de cada actividad te entrevista y te muestra su plan; solo empieza cuando le das <b>Proceder</b>. No envía, publica ni modifica nada sin tu aprobación.</p>
      <h4>Herramientas</h4><div class="tools">${a.tools.map(t => `<code>${esc(t)}</code>`).join('')}</div>`;
  }
  function bindProj(panel, k) {
    const P = agentProj[k] = agentProj[k] || { instr: '', docs: [] }; P.docs = P.docs || [];
    $('[data-psave]', panel).onclick = () => { P.instr = $('[name="pInstr"]', panel).value; saveAgentProj(); toast(`Instrucciones de ${AGENTS[k].name} guardadas.`); };
    const inp = $('[name="pDoc"]', panel);
    inp.onchange = async () => { P.instr = $('[name="pInstr"]', panel).value; const r = await readFiles(inp); r.filter(x => x.text).forEach(x => P.docs.push({ id: uid(), name: x.name, text: anonymize(x.text).text.slice(0, 20000) })); if (r.some(x => x.image)) toast('Las imágenes no se guardan como conocimiento: sube PDF, Word o texto.'); P.docs = P.docs.slice(-8); saveAgentProj(); renderPanel(); };
    panel.querySelectorAll('[data-pdel]').forEach(b => b.onclick = () => { P.docs.splice(+b.dataset.pdel, 1); saveAgentProj(); renderPanel(); });
    if (k === 'peticiones') bindRefs(panel);
  }

  // ---------------------------------------------------------------- Espacios de trabajo
  const projSelect = (name, sel, detect = false) => `<select name="${name}">${detect ? '<option value="">Detectar</option>' : ''}${projects.map(p => `<option ${p === sel ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>`;
  const filesLine = files => files && files.length ? `<ul class="file-list">${files.map((f, i) => `<li>📎 ${esc(f.name)}${f.image ? ' (imagen)' : ` · ${(f.text || '').length.toLocaleString('es-CO')} caracteres`}<button type="button" class="link-btn" data-rmfile="${i}">quitar</button></li>`).join('')}</ul>` : '';
  async function readFiles(input) {
    const out = [];
    for (const f of [...(input.files || [])]) {
      try {
        const x = await extractFile(f);
        if (x.images) x.images.forEach((im, i) => out.push({ name: `${x.name} (pág. ${i + 1})`, image: im, scanned: true }));
        else out.push(x);
      } catch (e) { toast(`${f.name}: ${e.message}`); }
    }
    input.value = '';
    return out;
  }

  const WORK = {};

  // ---- Valeria: recibe lo que envías al equipo y lo reparte
  WORK.coordinacion = {
    html() {
      const w = office.work.coordinacion;
      return `<p>Cuéntame qué necesitas y explícame el encargo. Se lo paso a quien corresponde.</p>
        <form id="wForm">
          <label>¿Qué necesitas?<textarea name="text" rows="6" placeholder="Ej.: Pieza informativa para Madero sobre el lavado de tanques del jueves de 8 a. m. a 2 p. m.">${esc(w.text || '')}</textarea></label>
          <label>¿Para quién?<select name="to">
            <option value="">Que Valeria decida</option>
            <option value="piezas" ${w.to === 'piezas' ? 'selected' : ''}>Mateo · Pieza informativa</option>
            <option value="textos" ${w.to === 'textos' ? 'selected' : ''}>Tomás · Revisar un texto</option>
            <option value="peticiones" ${w.to === 'peticiones' ? 'selected' : ''}>Daniela · Derecho de petición</option>
          </select></label>
          <label>Proyecto${projSelect('project', w.project, true)}</label>
          <label>Adjuntos (opcional: PDF, Word, Excel, texto o imagen)<input type="file" name="files" multiple accept=".pdf,.docx,.txt,.md,.csv,.xlsx,.xls,image/*"></label>
          ${filesLine(w.files)}
          <button class="btn btn-primary" ${office.status.coordinacion ? 'disabled' : ''}>Enviar al equipo</button>
        </form>`;
    },
    bind(panel) {
      const w = office.work.coordinacion, f = $('#wForm', panel);
      const keep = () => { w.text = f.text.value; w.to = f.to.value; w.project = f.project.value; };
      f.files.onchange = async () => { keep(); w.files = [...(w.files || []), ...(await readFiles(f.files))]; renderPanel(); };
      panel.querySelectorAll('[data-rmfile]').forEach(b => b.onclick = () => { keep(); w.files.splice(Number(b.dataset.rmfile), 1); renderPanel(); });
      f.onsubmit = async e => { e.preventDefault(); keep(); if (!w.text.trim() && !(w.files || []).length) return toast('Cuéntame qué necesitas.'); await routeToTeam(); };
    }
  };
  function guessAgent(text) {
    const n = norm(text);
    if (/derecho de peticion|derechos de peticion|tutela|\bpqr|peticion|queja formal/.test(n)) return 'peticiones';
    if (/pieza|flyer|afiche|banner|grafic|imagen|post|diseñ|disen/.test(n)) return 'piezas';
    return 'textos';
  }
  async function routeToTeam() {
    const w = office.work.coordinacion;
    const text = w.text.trim(), files = w.files || [];
    let dest = w.to, why = '', project = w.project;
    if (!dest) {
      if (hasClaude()) {
        try {
          const r = await work('coordinacion', { verb: 'LEE', text: 'tu encargo', title: 'Repartir encargo', saveAs: null, fn: () => askClaude(projCtx('coordinacion').trimStart() + (projCtx('coordinacion') ? '\n\n' : '') + `Eres Valeria, coordinadora del equipo de Alianza Grupo Inmobiliario (administración de propiedad horizontal). Decide qué agente atiende el encargo: "piezas" (Mateo: piezas informativas/flyers), "textos" (Tomás: revisar redacción, coherencia, cohesión y ortografía de un texto), "peticiones" (Daniela: responder o revisar derechos de petición, tutelas o PQR). Proyectos válidos: ${projects.join(', ')}. Responde SOLO JSON: {"agente":"piezas|textos|peticiones","proyecto":"uno de la lista o General / AGI","motivo":"una frase para explicarle el encargo al agente"}`, text + (files.length ? `\n\nAdjuntos: ${files.map(f => f.name).join(', ')}` : '')) });
          const j = parseJson(r || '{}'); dest = AGENTS[j.agente] ? j.agente : ''; why = j.motivo || ''; if (!project && projects.includes(j.proyecto)) project = j.proyecto;
        } catch { }
      }
      dest = dest || guessAgent(text + ' ' + files.map(f => f.name).join(' '));
    }
    project = project || matchProject(text);
    if (w.taskId) { const tk = tasks.find(x => x.id === w.taskId); if (tk) { tk.agent = dest; if (tk.status === 'todo') tk.status = 'doing'; saveTasks(); } }
    logEvent('coordinacion', why || `Te paso: «${text.slice(0, 70)}${text.length > 70 ? '…' : ''}»`, true, dest);
    setBanner(`Entra: ${text.slice(0, 50)}${text.length > 50 ? '…' : ''} → ${AGENTS[dest].name}`);
    flyBetween('entrada', 'coordinacion'); setTimeout(() => flyBetween('coordinacion', dest), 700);
    const texts = files.filter(f => f.text), images = files.filter(f => f.image);
    const from = w.from || 'valeria';
    logAct('coordinacion', text, `Se lo pasé a ${AGENTS[dest].name}${why ? ': ' + why : ''}. ${AGENTS[dest].name} te hará sus preguntas antes de empezar.`, project, from);
    if (dest === 'piezas') {
      office.work.coordinacion = {};
      startActivity('piezas', { instr: text, project, from, taskId: w.taskId || null, payload: { info: text, refText: texts.map(f => f.text).join('\n\n').slice(0, 6000), refImages: images } });
    } else if (dest === 'textos') {
      office.work.coordinacion = {};
      const body = texts.map(f => f.text).join('\n\n');
      startActivity('textos', { instr: text, project, from, taskId: w.taskId || null, payload: { text: body || text, notes: body ? text : '' } });
    } else {
      const p = office.work.peticiones;
      Object.assign(p, { step: 1, analysis: null, answers: {}, result: null, taskId: w.taskId || null, actId: null, from });
      p.form = { ...p.form, project, contexto: text, modo: /revis|borrador|delegad/.test(norm(text)) ? 'revision' : 'responder' };
      p.docs = texts.map(f => ({ name: f.name, kind: /peticion|derecho|solicitud/.test(norm(f.name)) || !p.docs.length ? 'peticion' : 'soporte', text: anonymize(f.text, p.form.ocultar || '').text }));
      savePet(); office.work.coordinacion = {}; openAgent('peticiones', true);
      if (p.docs.some(d => d.kind === 'peticion')) runPetAnalysis();
      else toast('Daniela necesita el texto del derecho de petición: pégalo o adjúntalo.');
    }
  }

  // ---- Mateo: piezas informativas
  WORK.piezas = {
    html() {
      const w = office.work.piezas;
      const own = logos.filter(l => l.project === (w.project || projects[0]));
      return `<p>Pídeme una <b>pieza informativa</b>. Uso siempre los colores y el diseño de Alianza, con los logos originales del proyecto.</p>
        <form id="wForm">
          <label>Proyecto${projSelect('project', w.project)}</label>
          <label>Información de la pieza<textarea name="info" rows="4" placeholder="Ej.: Lavado de tanques el jueves 12 de noviembre de 8:00 a. m. a 2:00 p. m. Almacenar agua.">${esc(w.info || '')}</textarea></label>
          <label>Título (opcional)<input name="titulo" value="${esc(w.titulo || '')}"></label>
          <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="asIs" style="width:auto;margin:0" ${w.asIs ? 'checked' : ''}> Usar mi texto tal cual (solo diseñar)</label>
          ${hasOpenAI() ? `<div class="ai-box"><label style="display:flex;gap:8px;align-items:center;margin:0"><input type="checkbox" name="useAI" style="width:auto;margin:0" ${w.useAI === false ? '' : 'checked'}> Crear la imagen de fondo con ChatGPT</label>
            <label style="margin:8px 0 0">¿Qué imagen de fondo? (opcional)<input name="escena" value="${esc(w.escena || '')}" placeholder="Ej.: tanque de agua de un conjunto residencial moderno"></label>
            <small class="q-why">ChatGPT solo crea el fondo; textos, colores y logos los pone Mateo con la plantilla de Alianza.</small></div>` : ''}
          <details ${w.refText || (w.refImages || []).length ? 'open' : ''}><summary>Referencia (opcional)</summary>
            <label>Texto de referencia<textarea name="refText" rows="3">${esc(w.refText || '')}</textarea></label>
            <label>Imagen de referencia<input type="file" name="refImg" accept="image/*" multiple></label>
            ${(w.refImages || []).length ? `<ul class="file-list">${w.refImages.map((f, i) => `<li>🖼️ ${esc(f.name)}<button type="button" class="link-btn" data-rmimg="${i}">quitar</button></li>`).join('')}</ul>` : ''}
          </details>
          <h4>Logos de ${esc(w.project || projects[0])}</h4>
          <div class="logo-grid"><div class="logo-tile selected"><img src="${ALZ_LOGO}" alt="Alianza Grupo Inmobiliario SAS"><div>Alianza · siempre</div></div>${own.map(l => `<div class="logo-tile selected"><img src="${l.dataUrl}" alt=""><div>${esc(l.name)}</div></div>`).join('') || '<div class="sub" style="grid-column:1/-1">Sin logo del proyecto. Súbelo una vez y queda para siempre.</div>'}</div>
          <label style="margin-top:8px">Subir logo<input type="file" name="logoFile" accept="image/*"></label>
          <button class="btn btn-primary" ${office.status.piezas ? 'disabled' : ''}>${office.status.piezas ? 'Diseñando…' : 'Diseñar pieza informativa'}</button>
        </form>${resultBox('piezas', w.result)}`;
    },
    bind(panel) {
      const w = office.work.piezas, f = $('#wForm', panel);
      const keep = () => { w.project = f.project.value; w.info = f.info.value; w.titulo = f.titulo.value; w.asIs = f.asIs.checked; w.refText = f.refText.value; if (f.useAI) { w.useAI = f.useAI.checked; w.escena = f.escena.value; } };
      f.project.onchange = () => { keep(); renderPanel(); };
      f.refImg.onchange = async () => { keep(); w.refImages = [...(w.refImages || []), ...(await readFiles(f.refImg)).filter(x => x.image)]; renderPanel(); };
      panel.querySelectorAll('[data-rmimg]').forEach(b => b.onclick = () => { keep(); w.refImages.splice(Number(b.dataset.rmimg), 1); renderPanel(); });
      f.logoFile.onchange = () => { const file = f.logoFile.files[0]; if (!file) return; keep(); const rd = new FileReader(); rd.onload = async () => { await addLogo({ name: file.name, project: w.project || projects[0], dataUrl: rd.result }); renderPanel(); }; rd.readAsDataURL(file); };
      f.onsubmit = e => { e.preventDefault(); keep(); if (!w.info.trim() && !w.titulo.trim()) return toast('Escribe la información de la pieza.'); startActivity('piezas', { instr: w.info || w.titulo, project: w.project, taskId: w.taskId, payload: { info: w.info, titulo: w.titulo, asIs: w.asIs, useAI: w.useAI, escena: w.escena, refText: w.refText, refImages: w.refImages } }); };
      bindResult('piezas', panel, w.result, `pieza-${(w.project || 'alianza').replace(/\W+/g, '-').toLowerCase()}`);
    }
  };
  async function runPieza() {
    const w = office.work.piezas; w.project = w.project || projects[0];
    const title = `Pieza informativa · ${w.titulo || (w.info || '').split('\n')[0].slice(0, 50)}`;
    const out = await work('piezas', { verb: 'DISEÑA', text: (w.titulo || w.info || '').slice(0, 60), project: w.project, title, saveAs: 'image', taskId: w.taskId, fn: async () => {
      let titulo = w.titulo, texto = w.info;
      if (!w.asIs && hasClaude()) {
        office.activity.piezas = { verb: 'ESCRIBE', text: 'el texto de la pieza', t: Date.now() }; refreshOffice();
        const raw = await askClaude(PIEZA_SYSTEM + projCtx('piezas'), `${w.brief ? w.brief + '\n\n' : ''}Proyecto: ${w.project}\nInformación: ${w.info}\n${w.titulo ? 'Título sugerido: ' + w.titulo + '\n' : ''}${w.refText ? 'Texto de referencia:\n' + w.refText + '\n' : ''}${(w.refImages || []).length ? 'Se adjunta imagen de referencia.' : ''}`, (w.refImages || []).map(x => x.image));
        const j = parseJson(raw); titulo = j.titulo || titulo; texto = j.texto || texto;
        office.activity.piezas = { verb: 'DISEÑA', text: titulo, t: Date.now() }; refreshOffice();
      }
      if (hasOpenAI() && w.useAI !== false) { office.activity.piezas = { verb: 'PINTA', text: 'el fondo con ChatGPT', t: Date.now() }; refreshOffice(); }
      return runDesigner({ project: w.project, titulo: titulo || 'Información', texto: texto || '', useAI: hasOpenAI() && w.useAI !== false, escena: w.escena || '' });
    } });
    if (out) { w.result = { type: 'image', content: out, title, repoId: office.lastRepo?.piezas }; w.taskId = null; renderPanel(); }
  }

  // ---- Tomás: textos
  WORK.textos = {
    html() {
      const w = office.work.textos;
      return `<p>Pega el texto o adjunta el documento. Reviso redacción, coherencia, cohesión y ortografía, y te entrego solo el texto ajustado.</p>
        <form id="wForm">
          <label>Texto<textarea name="text" rows="9">${esc(w.text || '')}</textarea></label>
          <label>Documento (PDF, Word o texto)<input type="file" name="doc" accept=".pdf,.docx,.txt,.md"></label>
          <label>Indicaciones (opcional)<input name="notes" value="${esc(w.notes || '')}" placeholder="Ej.: más formal, para WhatsApp, más corto"></label>
          <button class="btn btn-primary" ${office.status.textos ? 'disabled' : ''}>${office.status.textos ? 'Revisando…' : 'Revisar texto'}</button>
        </form>${resultBox('textos', w.result)}`;
    },
    bind(panel) {
      const w = office.work.textos, f = $('#wForm', panel);
      const keep = () => { w.text = f.text.value; w.notes = f.notes.value; };
      f.doc.onchange = async () => { keep(); const r = await readFiles(f.doc); w.text = [w.text, ...r.filter(x => x.text).map(x => x.text)].filter(Boolean).join('\n\n'); renderPanel(); };
      f.onsubmit = e => { e.preventDefault(); keep(); if (!w.text.trim()) return toast('Pega el texto que quieres revisar.'); startActivity('textos', { instr: w.notes.trim() ? `Revisar el texto: ${w.notes.trim()}` : `Revisar redacción, coherencia, cohesión y ortografía de: «${w.text.trim().split('\n')[0].slice(0, 70)}»`, project: matchProject(w.text), taskId: w.taskId, payload: { text: w.text, notes: w.notes } }); };
      bindResult('textos', panel, w.result, 'texto-ajustado');
    }
  };
  async function runTextos() {
    const w = office.work.textos;
    if (!hasClaude()) return toast('Claude aún no está disponible.');
    const title = `Texto ajustado · ${w.text.trim().split('\n')[0].slice(0, 50)}`;
    const out = await work('textos', { verb: 'REVISA', text: w.text.trim().slice(0, 60), project: matchProject(w.text), title, taskId: w.taskId, fn: () => askClaude(TEXTOS_SYSTEM + projCtx('textos'), (w.notes ? `Indicaciones: ${w.notes}\n\n` : '') + 'TEXTO:\n' + w.text.slice(0, 60000)) });
    if (out) { w.result = { type: 'text', content: out.trim(), title, repoId: office.lastRepo?.textos }; w.taskId = null; renderPanel(); }
  }

  // ---- Daniela: derechos de petición (cargar → preguntas → borrador)
  WORK.peticiones = {
    html() {
      const p = office.work.peticiones, f = p.form || {};
      const docs = p.docs || [];
      const byKind = kind => docs.map((d, i) => ({ ...d, i })).filter(d => d.kind === kind);
      const docList = list => list.length ? `<ul class="file-list">${list.map(d => `<li>📎 ${esc(d.name)} · ${(d.text || '').length.toLocaleString('es-CO')} caracteres<button type="button" class="link-btn" data-rmdoc="${d.i}">quitar</button></li>`).join('')}</ul>` : '';
      const imgList = kind => { const l = petImages.map((x, i) => ({ ...x, i })).filter(x => x.kind === kind); return l.length ? `<ul class="file-list">${l.map(x => `<li>🖼️ ${esc(x.name)}<button type="button" class="link-btn" data-rmimg="${x.i}">quitar</button></li>`).join('')}</ul>` : ''; };
      const steps = `<ol class="steps"><li class="${p.step === 1 ? 'on' : ''}">Cargar</li><li class="${p.step === 2 ? 'on' : ''}">Mis preguntas</li><li class="${p.step === 3 ? 'on' : ''}">Borrador</li></ol>`;
      if (p.step === 2 && p.analysis) {
        const a = p.analysis;
        return steps + `<div class="pet-sum"><b>${esc(a.tipo || 'Derecho de petición')}</b>${p.form.radicado ? ` · recibido ${esc(fmtDate(p.form.radicado))}` : ''}${a.vence ? ` · <span class="chip ${businessDaysLeft(a.vence) <= 3 ? 'red' : 'gold'}">vence ${esc(fmtDate(a.vence))} (${businessDaysLeft(a.vence)} días hábiles)</span>` : ''}
          <p>${esc(a.resumen || '')}</p>
          ${(a.puntos || []).length ? `<h4>Lo que solicita</h4><ol>${a.puntos.map(x => `<li>${esc(x.solicitud || x)}</li>`).join('')}</ol>` : ''}
          ${(a.vacios || []).length ? `<h4>Información que falta</h4><ul>${a.vacios.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</div>
          <form id="wForm"><h4>Antes de redactar, respóndeme</h4>
            ${(a.preguntas || []).map((q, i) => `<label>${i + 1}. ${esc(q.pregunta)}${q.motivo ? `<small class="q-why">${esc(q.motivo)}</small>` : ''}<textarea name="q${i}" rows="2" placeholder="Si no lo sabes, déjalo vacío y quedará como [PENDIENTE]">${esc((p.answers || {})['q' + i] || '')}</textarea></label>${micBtn('q' + i)}`).join('') || '<p class="sub">No tengo dudas; puedo generar el borrador.</p>'}
            <label class="voice-box">🎙️ Respóndeme todo de una vez (escríbelo o díctalo)<small class="q-why">Habla con naturalidad: yo identifico qué respuesta va con cada pregunta.</small><textarea name="voz" rows="4">${esc((p.answers || {}).voz || '')}</textarea></label>${micBtn('voz', '🎤 Dictar respuesta')}
            <label>¿Algo más que deba tener en cuenta?<textarea name="extra" rows="2">${esc((p.answers || {}).extra || '')}</textarea></label>
            <h4>Documentos o imágenes adicionales</h4>
            <p class="sub" style="margin-top:0">Agrega lo que te pedí o lo que ayude a responder: presupuestos, actas, capturas, fotos.</p>
            <input type="file" name="fExtra" multiple accept=".pdf,.docx,.txt,.md,.csv,.xlsx,.xls,image/*">
            ${docList(byKind('adicional'))}${imgList('adicional')}
            ${petImages.length ? '<div class="notice warn">🖼️ Las imágenes se envían tal cual: tapa nombres, cédulas, firmas y teléfonos antes de subirlas.</div>' : ''}
            ${byKind('adicional').length || petImages.some(i => i.kind === 'adicional') ? '<button type="button" class="btn btn-ghost btn-sm" id="petReanalyze">🔄 Analizar de nuevo con lo que agregué</button>' : ''}
            <div class="toolbar"><button type="button" class="btn btn-ghost" id="petBack">← Volver a los documentos</button><button class="btn btn-primary" ${office.status.peticiones ? 'disabled' : ''}>${office.status.peticiones ? 'Redactando…' : p.form.modo === 'revision' ? 'Revisar el borrador' : 'Generar borrador'}</button></div>
          </form>`;
      }
      if (p.step === 3 && p.result) {
        return steps + resultBox('peticiones', p.result) + `<div class="toolbar"><button class="btn btn-ghost btn-sm" id="petBack2">← Ajustar respuestas</button><button class="btn btn-ghost btn-sm" id="petNew">Nueva petición</button></div>`;
      }
      const hidden = docs.reduce((n, d) => n + (d.hidden || 0), 0);
      return steps + `<form id="wForm">
          <div class="seg seg-sm"><button type="button" class="${f.modo !== 'revision' ? 'active' : ''}" data-modo="responder">Responder petición</button><button type="button" class="${f.modo === 'revision' ? 'active' : ''}" data-modo="revision">Revisar borrador de un delegado</button></div>
          <div class="row"><label>Proyecto${projSelect('project', f.project)}</label><label>Fecha de recibido<span class="date-dual"><input name="radicadoTxt" placeholder="Escríbela: 6/11/2026 o 6 de noviembre" value="${esc(f.radicadoTxt || '')}"><input type="date" name="radicado" value="${esc(f.radicado || '')}" aria-label="Elegir en el calendario"></span>${f.radicado ? `<small class="q-why">→ ${esc(fmtDate(f.radicado))}</small>` : ''}</label></div>
          <label>Derecho de petición (pégalo o adjúntalo)<textarea name="peticion" rows="4" placeholder="Pega aquí el texto de la petición">${esc(f.peticion || '')}</textarea></label>
          <input type="file" name="fPet" accept=".pdf,.docx,.txt,.md,image/*" multiple>${docList(byKind('peticion'))}${imgList('peticion')}
          ${f.modo === 'revision' ? `<label>Borrador del delegado<textarea name="borrador" rows="4">${esc(f.borrador || '')}</textarea></label><input type="file" name="fBor" accept=".pdf,.docx,.txt,.md">${docList(byKind('borrador'))}` : ''}
          <label>Soportes para validar (presupuestos, actas, circulares, contratos, fotos…)<input type="file" name="fSop" multiple accept=".pdf,.docx,.txt,.md,.csv,.xlsx,.xls,image/*"></label>${docList(byKind('soporte'))}${imgList('soporte')}
          ${petImages.length ? '<div class="notice warn">🖼️ Las imágenes y los PDF escaneados se envían tal cual: antes de subirlos, tapa nombres, cédulas, firmas y teléfonos.</div>' : ''}
          <label>Contexto (lo que debo saber)<textarea name="contexto" rows="3" placeholder="Ej.: la cuota se calcula con el presupuesto provisional aprobado por la constructora…">${esc(f.contexto || '')}</textarea></label>
          <label>Qué queremos darle a conocer al propietario<textarea name="accion" rows="2" placeholder="Ej.: explicar cómo se calcula la cuota y que no hay lugar a devolución">${esc(f.accion || '')}</textarea></label>
          <label>Nombres u otros datos a ocultar (separados por coma)<input name="ocultar" value="${esc(f.ocultar || '')}" placeholder="Ej.: nombres del propietario, del arrendatario…"></label>
          <div class="notice">🔒 Antes de que yo lo lea, se ocultan correos, teléfonos, documentos de identidad, direcciones y nombres detectados${hidden ? ` (${hidden} datos ocultos hasta ahora)` : ''}. Revisa la vista previa y agrega arriba cualquier nombre que se haya escapado.</div>
          <details><summary>Ver lo que yo recibo</summary><div class="output small">${esc(petPreview().slice(0, 3000)) || 'Aún no hay documentos.'}</div></details>
          <button class="btn btn-primary" ${office.status.peticiones ? 'disabled' : ''}>${office.status.peticiones ? 'Analizando…' : 'Analizar y preguntarme'}</button>
        </form>`;
    },
    bind(panel) {
      const p = office.work.peticiones;
      const back = $('#petBack', panel); if (back) back.onclick = () => { keepAnswers(); p.step = 1; savePet(); renderPanel(); refreshOffice(); };
      const back2 = $('#petBack2', panel); if (back2) back2.onclick = () => { p.step = 2; savePet(); renderPanel(); };
      const nw = $('#petNew', panel); if (nw) nw.onclick = () => { petImages.length = 0; office.work.peticiones = { step: 1, form: { modo: 'responder' }, docs: [] }; savePet(); renderPanel(); refreshOffice(); };
      if (p.step === 3) return bindResult('peticiones', panel, p.result, 'respuesta-derecho-de-peticion');
      const f = $('#wForm', panel);
      function keepAnswers() { if (p.step !== 2 || !f) return; p.answers = Object.fromEntries([...f.querySelectorAll('textarea')].map(t => [t.name, t.value])); savePet(); }
      const addFiles = (input, kind, before) => input && (input.onchange = async () => {
        before(); const r = await readFiles(input);
        r.forEach(x => { if (x.image) petImages.push({ name: x.name, image: x.image, kind }); else if (x.text) { const an = anonymize(x.text, p.form.ocultar || ''); p.docs.push({ name: x.name, kind, text: an.text, hidden: an.count }); } });
        savePet(); renderPanel();
      });
      panel.querySelectorAll('[data-rmimg]').forEach(b => b.onclick = () => { keepAnswers(); petImages.splice(Number(b.dataset.rmimg), 1); renderPanel(); });
      if (p.step === 2) {
        addFiles(f.fExtra, 'adicional', keepAnswers);
        panel.querySelectorAll('[data-rmdoc]').forEach(b => b.onclick = () => { keepAnswers(); p.docs.splice(Number(b.dataset.rmdoc), 1); savePet(); renderPanel(); });
        const ra = $('#petReanalyze', panel); if (ra) ra.onclick = () => { keepAnswers(); runPetAnalysis(true); };
        f.onsubmit = e => { e.preventDefault(); keepAnswers(); petPlan(); }; return;
      }
      f.radicadoTxt.onchange = () => { const d = parsePastDate(f.radicadoTxt.value); if (d) { f.radicado.value = d; keep(); renderPanel(); } else if (f.radicadoTxt.value.trim()) toast('No entendí la fecha. Prueba con 6/11/2026 o «6 de noviembre».'); };
      f.radicado.onchange = () => { f.radicadoTxt.value = ''; keep(); renderPanel(); };
      const keep = () => { Object.assign(p.form, { radicadoTxt: f.radicadoTxt.value, project: f.project.value, radicado: f.radicado.value || parsePastDate(f.radicadoTxt.value) || '', peticion: f.peticion.value, contexto: f.contexto.value, accion: f.accion.value, ocultar: f.ocultar.value }); if (f.borrador) p.form.borrador = f.borrador.value; savePet(); };
      panel.querySelectorAll('[data-modo]').forEach(b => b.onclick = () => { keep(); p.form.modo = b.dataset.modo; savePet(); renderPanel(); });
      addFiles(f.fPet, 'peticion', keep); addFiles(f.fBor, 'borrador', keep); addFiles(f.fSop, 'soporte', keep);
      panel.querySelectorAll('[data-rmdoc]').forEach(b => b.onclick = () => { keep(); p.docs.splice(Number(b.dataset.rmdoc), 1); savePet(); renderPanel(); });
      f.ocultar.onchange = () => { keep(); p.docs = p.docs.map(d => { const an = anonymize(d.text, p.form.ocultar || ''); return { ...d, text: an.text, hidden: (d.hidden || 0) + an.count }; }); savePet(); renderPanel(); };
      f.onsubmit = e => { e.preventDefault(); keep(); if (!p.form.peticion.trim() && !p.docs.some(d => d.kind === 'peticion') && !petImages.some(i => i.kind === 'peticion')) return toast('Pega o adjunta el derecho de petición.'); runPetAnalysis(); };
    }
  };
  function petMaterial() {
    const p = office.work.peticiones, f = p.form, hide = f.ocultar || '';
    const pet = [anonymize(f.peticion || '', hide).text, ...p.docs.filter(d => d.kind === 'peticion').map(d => d.text)].filter(x => x.trim()).join('\n\n').slice(0, 25000);
    const bor = [anonymize(f.borrador || '', hide).text, ...p.docs.filter(d => d.kind === 'borrador').map(d => d.text)].filter(x => x.trim()).join('\n\n').slice(0, 20000);
    let budget = 45000;
    const sop = p.docs.filter(d => d.kind === 'soporte' || d.kind === 'adicional').map(d => { const t = d.text.slice(0, Math.min(15000, budget)); budget -= t.length; return t ? `### ${d.kind === 'adicional' ? 'Documento adicional' : 'Soporte'}: ${d.name}\n${t}` : ''; }).filter(Boolean).join('\n\n');
    return { pet, bor, sop, ctx: anonymize(f.contexto || '', hide).text, acc: anonymize(f.accion || '', hide).text };
  }
  const imgNote = () => petImages.length ? `\n\nSE ADJUNTAN ${petImages.length} IMÁGENES (${petImages.map(i => `${i.name}: ${{ peticion: 'petición', soporte: 'soporte', adicional: 'documento adicional', borrador: 'borrador del delegado' }[i.kind] || i.kind}`).join('; ')}). Léelas como parte del material. Nunca transcribas nombres, cédulas, firmas ni otros datos personales que aparezcan en ellas.` : '';
  function petPreview() { const m = petMaterial(); return [m.pet && 'PETICIÓN:\n' + m.pet, m.bor && 'BORRADOR DEL DELEGADO:\n' + m.bor, m.sop].filter(Boolean).join('\n\n'); }
  async function runPetAnalysis(again = false) {
    const p = office.work.peticiones, m = petMaterial();
    const prev = again && p.analysis ? (p.analysis.preguntas || []).map((q, i) => `P: ${q.pregunta}\nR: ${(p.answers['q' + i] || '').trim() || '(sin responder)'}`).join('\n') + ((p.answers.voz || '').trim() ? `\nRespuesta libre (dictada): ${p.answers.voz}` : '') : '';
    if (!hasClaude()) return toast('Claude aún no está disponible.');
    const out = await work('peticiones', { verb: 'ANALIZA', text: 'la petición y los soportes', project: p.form.project, title: 'Análisis de petición', saveAs: null, fn: () => askClaude(PET_ROLE + projCtx('peticiones') + `
TAREA AHORA: analiza el material y, ANTES de redactar, prepara tus preguntas para la coordinadora. ${p.form.modo === 'revision' ? 'Vas a revisar el borrador de un delegado frente a la petición.' : 'Vas a responder la petición.'}
Pregunta solo lo necesario para responder de fondo cada punto sin inventar (cifras, fechas, decisiones, soportes, postura de la Administración). Máximo 8 preguntas, concretas.
Responde SOLO JSON: {"tipo":"Derecho de petición|Tutela|PQR|Queja|Requerimiento","plazoDias":10|15|30|null,"resumen":"2 o 3 frases","puntos":[{"solicitud":"lo que pide, en una frase"}],"vacios":["información que no está en los documentos"],"preguntas":[{"pregunta":"...","motivo":"por qué la necesito"}]}`,
      `Fecha de recibido: ${p.form.radicado || 'sin dato'}\nProyecto: ${p.form.project || 'sin dato'}\nContexto de la coordinadora: ${m.ctx || 'ninguno'}\nQué queremos dar a conocer: ${m.acc || 'sin dato'}\n\nPETICIÓN:\n${m.pet}\n\n${m.bor ? 'BORRADOR DEL DELEGADO:\n' + m.bor + '\n\n' : ''}${m.sop ? 'SOPORTES:\n' + m.sop : ''}${prev ? '\n\nRESPUESTAS QUE YA DIO LA COORDINADORA (no repitas lo ya respondido):\n' + prev : ''}${imgNote()}`, petImages.map(i => i.image)) });
    if (!out) return;
    try {
      const a = parseJson(out);
      if (a.plazoDias && p.form.radicado) a.vence = addBusinessDays(p.form.radicado, Number(a.plazoDias));
      p.analysis = a; if (!again) p.answers = {}; else p.answers = { voz: p.answers.voz || '', extra: p.answers.extra || '' }; p.step = 2;
      let act = p.actId && actOf(p.actId);
      if (!act || ['hecha', 'cancelada'].includes(act.status)) { act = newAct('peticiones', { instr: (p.form.modo === 'revision' ? 'Revisar el borrador del delegado' : 'Responder derecho de petición') + (a.resumen ? `: ${a.resumen}` : ''), project: p.form.project || '', from: p.from || 'directo', taskId: p.taskId }); p.actId = act.id; }
      act.native = true; act.status = 'preguntas'; act.qa = (a.preguntas || []).map(q => ({ q: q.pregunta, why: q.motivo || '', opts: [], a: '' })); saveAct(act); savePet();
      logEvent('peticiones', `Tengo ${(a.preguntas || []).length} preguntas antes de redactar`, true, 'vos');
    } catch { toast('No pude leer el análisis; intenta de nuevo.'); }
    renderPanel(); refreshOffice();
  }
  // Antes de redactar, Daniela muestra su plan y espera «Proceder».
  function petPlan() {
    const p = office.work.peticiones, a = p.analysis || {};
    let act = p.actId && actOf(p.actId);
    if (!act) { act = newAct('peticiones', { instr: 'Responder derecho de petición' + (a.resumen ? `: ${a.resumen}` : ''), project: p.form.project || '', taskId: p.taskId }); act.native = true; p.actId = act.id; savePet(); }
    act.qa = (a.preguntas || []).map((q, i) => ({ q: q.pregunta, why: q.motivo || '', opts: [], a: (p.answers['q' + i] || '').trim() }));
    if ((p.answers.voz || '').trim()) act.qa.push({ q: 'Respuesta libre (dictada)', why: '', opts: [], a: p.answers.voz.trim() });
    if ((p.answers.extra || '').trim()) act.qa.push({ q: 'Indicaciones adicionales', why: '', opts: [], a: p.answers.extra.trim() });
    showAct(act); makePlan(act);
  }
  async function runPetDraft() {
    const p = office.work.peticiones, m = petMaterial(), a = p.analysis || {};
    const qa = (a.preguntas || []).map((q, i) => `P: ${q.pregunta}\nR: ${(p.answers['q' + i] || '').trim() || '[sin respuesta: marcar como PENDIENTE]'}`).join('\n\n');
    const refs = office.refs.slice(0, 2).map((r, i) => `### Respuesta modelo ${i + 1} (solo como guía de ESTRUCTURA y estilo; no uses su información)\n${r.text.slice(0, 6000)}`).join('\n\n');
    const revision = p.form.modo === 'revision';
    const task = revision ? `TAREA: revisa el borrador del delegado frente a la petición y entrega:
1) VEREDICTO: Listo para enviar / Requiere ajustes / Rehacer.
2) ¿RESPONDE CADA PUNTO?: lista "punto → Sí / No / Parcial" con una frase.
3) OBSERVACIONES: fondo, forma, tono, datos personales, cifras sin soporte, plazos.
4) VERSIÓN CORREGIDA completa siguiendo la estructura.` : `TAREA: redacta el BORRADOR de respuesta siguiendo la estructura. Responde de fondo cada punto, en el mismo orden de la petición. Al final, después de una línea "---", agrega "PENDIENTES POR VALIDAR:" con la lista de vacíos que quedaron marcados (si no hay, escribe "Ninguno").`;
    const title = `${revision ? 'Revisión' : 'Respuesta'} · ${(a.resumen || p.form.contexto || 'derecho de petición').slice(0, 60)}`;
    const out = await work('peticiones', { verb: revision ? 'REVISA' : 'REDACTA', text: revision ? 'el borrador del delegado' : 'la respuesta', project: p.form.project, title, taskId: p.taskId, fn: () => askClaude(PET_ROLE + projCtx('peticiones') + '\n\n' + PET_STRUCT + '\n\n' + task + '\nResponde solo con el documento, en texto plano.',
      `Fecha de recibido: ${p.form.radicado || '[PENDIENTE]'}\nProyecto / conjunto: ${p.form.project || '[PENDIENTE]'}\nTipo: ${a.tipo || ''}\nContexto de la coordinadora: ${m.ctx || 'ninguno'}\nQué queremos dar a conocer: ${m.acc || 'sin dato'}\n\nRESPUESTAS DE LA COORDINADORA A TUS PREGUNTAS:\n${qa || 'Sin preguntas.'}\n${(p.answers.voz || '').trim() ? '\nRESPUESTA LIBRE DE LA COORDINADORA (puede venir dictada por voz, con errores de transcripción; interprétala y úsala para responder las preguntas que correspondan):\n' + p.answers.voz : ''}${(p.answers.extra || '').trim() ? '\nIndicaciones adicionales: ' + p.answers.extra : ''}\n\nPETICIÓN:\n${m.pet}\n\n${m.bor ? 'BORRADOR DEL DELEGADO:\n' + m.bor + '\n\n' : ''}${m.sop ? 'SOPORTES:\n' + m.sop + '\n\n' : ''}${refs}${imgNote()}`, petImages.map(i => i.image)) });
    if (out) { p.result = { type: 'text', content: out.trim(), title, repoId: office.lastRepo?.peticiones }; p.step = 3; p.taskId = null; savePet(); renderPanel(); refreshOffice(); }
  }
  // Respuestas modelo (solo estructura), anonimizadas
  function refsHtml() {
    return `<h4>Respuestas modelo (solo estructura)</h4>
      <p class="sub">Súbeme hasta 3 respuestas que te gusten. Tomo su estructura y estilo, nunca su información. Se guardan sin datos personales.</p>
      ${office.refs.length ? `<ul class="file-list">${office.refs.map((r, i) => `<li>📄 ${esc(r.name)}<button type="button" class="link-btn" data-rmref="${i}">quitar</button></li>`).join('')}</ul>` : '<p class="sub">Mientras tanto uso la estructura de las respuestas que ya me compartiste.</p>'}
      <input type="file" id="refFile" accept=".pdf,.docx,.txt" multiple>`;
  }
  function saveRefs() { store.set('office.refs', office.refs); if (HOST.db) HOST.db.doc('meta/referencias').set({ items: JSON.parse(JSON.stringify(office.refs)) }).catch(dbFail); }
  function bindRefs(panel) {
    const inp = $('#refFile', panel);
    if (inp) inp.onchange = async () => { const r = await readFiles(inp); r.filter(x => x.text).forEach(x => office.refs.push({ name: x.name, text: anonymize(x.text).text.slice(0, 8000) })); office.refs = office.refs.slice(-3); saveRefs(); renderPanel(); toast('Respuesta modelo guardada.'); };
    panel.querySelectorAll('[data-rmref]').forEach(b => b.onclick = () => { office.refs.splice(Number(b.dataset.rmref), 1); saveRefs(); renderPanel(); });
  }

  // ---- Sofía: resumen de la bandeja y búsqueda de correos
  WORK.bandeja = {
    html() {
      const ib = office.inbox, w = office.work.bandeja;
      const list = (arr, fn) => arr && arr.length ? `<ul class="ib-list">${arr.map(fn).join('')}</ul>` : '';
      const link = x => x.url ? ` <a target="_blank" rel="noopener" href="${esc(x.url)}">Abrir</a>` : '';
      return `<form id="findForm" class="find-mini"><input name="q" value="${esc(w.query || '')}" placeholder="Busca un correo: quién lo envió, tema, fecha aproximada…" aria-label="Buscar un correo"><button class="btn btn-primary btn-sm" ${office.status.bandeja ? 'disabled' : ''}>Buscar</button></form>
        ${w.found ? `<div class="found">${w.found.length ? w.found.map(r => `<div class="found-row"><b>${esc(r.subject)}</b><small>${esc(r.from)} · ${esc(r.date)}</small><div class="toolbar"><button class="btn btn-ghost btn-sm" data-copy="${esc(r.subject)}">Copiar asunto</button>${r.url ? `<a class="btn btn-ghost btn-sm" target="_blank" rel="noopener" href="${esc(r.url)}">Abrir en Gmail</a>` : ''}</div></div>`).join('') : '<p class="sub">No encontré correos con esa descripción. Prueba con otra palabra o un remitente.</p>'}</div>` : ''}
        <div class="toolbar" style="margin-top:12px"><button class="btn btn-gold btn-sm" id="ibNow" ${office.status.bandeja ? 'disabled' : ''}>${office.status.bandeja ? 'Leyendo…' : ib ? 'Actualizar resumen' : 'Resumir mis no leídos'}</button>${ib ? `<span class="sub" style="margin:0">${ib.total || 0} sin leer · ${esc(ago(ib.at))}</span>` : ''}<button class="btn btn-ghost btn-sm" id="goFolders">Ver carpetas</button></div>
        ${ib ? `<p class="ib-sum">${esc(ib.resumen || '')}</p>
          ${(ib.grupos || []).length ? `<div class="ib-chips">${ib.grupos.map(g => `<span class="chip">${esc(g.tema)} · <b>${g.cantidad}</b></span>`).join('')}</div>` : ''}
          ${(ib.derechos || []).length ? `<h4>Derechos de petición (${ib.derechos.length})</h4>${list(ib.derechos, d => `<li><b>${esc(d.asunto)}</b><small>${esc(d.proyecto || '')} · recibido ${esc(fmtDate(d.fecha))}${d.vence ? ` · <span class="${businessDaysLeft(d.vence) <= 3 ? 'red-t' : ''}">vence ${esc(fmtDate(d.vence))}</span>` : ''}</small>${link(d)}</li>`)}` : ''}
          ${(ib.citaciones || []).length ? `<h4>Citaciones y reuniones</h4>${list(ib.citaciones, (c, i) => `<li><b>${esc(c.asunto)}</b><small>${c.fecha ? esc(fmtDate(c.fecha)) : 'sin fecha'}${c.hora ? ' · ' + esc(c.hora) : ''}</small>${link(c)} <button type="button" class="link-btn" data-cit="${i}">+ Tarea</button></li>`)}` : ''}
          ${(ib.pendientes || []).length ? `<h4>Pendientes</h4>${list(ib.pendientes, x => `<li><b>${esc(x.asunto)}</b><small>${esc(x.accion || '')}</small>${link(x)}</li>`)}` : ''}` : '<p class="sub">Leo tus correos no leídos (solo lectura) y te digo cuántos derechos de petición hay, sus fechas, las citaciones y lo pendiente.</p>'}`;
    },
    bind(panel) {
      const f = $('#findForm', panel); f.onsubmit = e => { e.preventDefault(); const q = f.q.value.trim(); if (q) findEmail(q); };
      $('#ibNow', panel).onclick = () => runInboxSummary();
      $('#goFolders', panel).onclick = () => { setView('correo'); if (!gmail.token) connectGmail(); };
      panel.querySelectorAll('[data-copy]').forEach(b => b.onclick = () => navigator.clipboard.writeText(b.dataset.copy).then(() => toast('Asunto copiado.'), () => toast('Selecciona el asunto y cópialo.')));
      panel.querySelectorAll('[data-cit]').forEach(b => b.onclick = () => {
        const c = office.inbox.citaciones[Number(b.dataset.cit)];
        tasks.push({ id: uid(), created: Date.now(), status: 'todo', title: c.asunto, project: matchProject(c.asunto + ' ' + (c.proyecto || '')), priority: 'media', due: c.fecha || '', time: c.hora || '', remind: c.fecha ? '1440' : '', notes: c.url ? 'Correo: ' + c.url : '' });
        saveTasks(); b.textContent = '✓ En Tareas'; b.disabled = true;
      });
    }
  };
  function threadRows(threads) {
    return threads.map(th => {
      const ms = th.messages || [], last = ms[ms.length - 1] || {}, first = ms[0] || {};
      const nm = m => ((m.addressDisplayNames || []).find(x => x.emailAddress === m.sender) || {}).displayName || m.sender || '';
      return { id: th.id, subject: last.subject || first.subject || '(sin asunto)', from: nm(last), date: last.date ? new Date(last.date).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric', timeZone: TZ }) : '', day: ymd(last.date), snippet: decodeEntities(last.snippet || '').slice(0, 200), url: th.viewUrl || last.viewUrl || '' };
    });
  }
  async function runInboxSummary(focus = true) {
    if (!HOST.mcp) return toast(HOST_FRAME ? 'Gmail se está conectando; intenta en un momento.' : 'El resumen de la bandeja funciona en la versión publicada en claude.ai.');
    if (!hasClaude()) return toast('Claude aún no está disponible.');
    await work('bandeja', { verb: 'LEE', text: 'tus correos no leídos', title: 'Resumen de la bandeja', saveAs: null, focus, fn: async () => {
      let threads = [], pageToken;
      for (let i = 0; i < 2; i++) {
        const r = await HOST.mcp.callTool(GMAIL, 'search_threads', { query: 'is:unread in:inbox', pageSize: 50, view: 'THREAD_VIEW_SUMMARY', ...(pageToken ? { pageToken } : {}) });
        threads = threads.concat((r.payload && r.payload.threads) || []); pageToken = r.payload && r.payload.nextPageToken; if (!pageToken) break;
      }
      const rows = threadRows(threads);
      if (!rows.length) { office.inbox = { at: Date.now(), total: 0, resumen: 'No tienes correos sin leer en la bandeja de entrada.', grupos: [], derechos: [], citaciones: [], pendientes: [] }; return ''; }
      const raw = await askClaude(projCtx('bandeja').trimStart() + (projCtx('bandeja') ? '\n\n' : '') + `Eres Sofía, de la Coordinación de Proyectos de Alianza Grupo Inmobiliario (administración de propiedad horizontal en Colombia). Recibes los correos NO LEÍDOS de la bandeja (asunto, remitente, fecha y fragmento). Hoy es ${todayStr()}. Proyectos: ${projects.join(', ')}.
Haz un resumen breve para la coordinadora. Responde SOLO JSON:
{"resumen":"2 a 4 frases: cuántos correos, qué temas predominan y qué es lo más urgente","grupos":[{"tema":"Derechos de petición|Citaciones y reuniones|Pendientes de respuesta|Informes y contabilidad|Obras y mantenimiento|Informativos|Otros","cantidad":n}],"derechos":[{"id":"id del hilo","asunto":"...","fecha":"YYYY-MM-DD (fecha del correo)","proyecto":"..."}],"citaciones":[{"id":"...","asunto":"...","fecha":"YYYY-MM-DD del evento o null","hora":"HH:MM o null"}],"pendientes":[{"id":"...","asunto":"...","accion":"qué hay que hacer, una frase"}]}
Incluye en "derechos" solo derechos de petición, tutelas o PQR. En "pendientes", máximo 8, los que requieren acción de la coordinadora. No inventes datos.`, JSON.stringify(rows.map(({ url, day, ...x }) => x)));
      const j = parseJson(raw), byId = Object.fromEntries(rows.map(r => [r.id, r]));
      const withUrl = arr => (arr || []).filter(x => byId[x.id]).map(x => ({ ...x, url: byId[x.id].url }));
      const derechos = withUrl(j.derechos).map(d => ({ ...d, fecha: d.fecha || byId[d.id].day, vence: addBusinessDays(d.fecha || byId[d.id].day, 15) }));
      office.inbox = { at: Date.now(), total: rows.length, resumen: j.resumen || '', grupos: j.grupos || [], derechos, citaciones: withUrl(j.citaciones), pendientes: withUrl(j.pendientes) };
      logAct('bandeja', `Resumir ${rows.length} correos no leídos`, office.inbox.resumen || 'Resumen listo.');
      return '';
    } });
    if (office.inbox) {
      store.set('office.inbox', office.inbox); store.set('scanOk', true);
      if (HOST.db) HOST.db.doc('scans/bandeja').set(JSON.parse(JSON.stringify(office.inbox))).catch(dbFail);
      office.flash.bandeja = { title: `${office.inbox.total} sin leer`, sub: `${(office.inbox.derechos || []).length} derechos de petición`, t: Date.now() };
    }
    refreshOffice(); if (office.open === 'bandeja') renderPanel();
    if (ui.view === 'bandeja') renderView();
    pullComiteLabel(false);
  }
  async function findEmail(q, log = true) {
    if (!HOST.mcp) return toast(HOST_FRAME ? 'Gmail se está conectando; intenta en un momento.' : 'La búsqueda de correos funciona en la versión publicada en claude.ai.');
    const w = office.work.bandeja; w.query = q; w.found = null;
    await work('bandeja', { verb: 'BUSCA', text: q.slice(0, 50), title: 'Buscar correo', saveAs: null, fn: async () => {
      let queries = [q];
      if (hasClaude()) {
        try { const j = parseJson(await askClaude(`Convierte la descripción de un correo en búsquedas de Gmail. Hoy es ${todayStr()}. Usa operadores (from:, subject:, after:YYYY/MM/DD, before:, has:attachment) solo si la descripción los sugiere; prefiere palabras clave sin comillas. Responde SOLO JSON: {"queries":["búsqueda precisa","búsqueda más amplia","búsqueda aún más amplia"]}`, q)); if (Array.isArray(j.queries) && j.queries.length) queries = j.queries.slice(0, 3); } catch { }
      }
      for (const query of queries) {
        const r = await HOST.mcp.callTool(GMAIL, 'search_threads', { query, pageSize: 8, view: 'THREAD_VIEW_SUMMARY' });
        const rows = threadRows((r.payload && r.payload.threads) || []);
        if (rows.length) { w.found = rows; return ''; }
      }
      w.found = []; return '';
    } });
    if (log && w.found) logAct('bandeja', `Buscar correo: ${q}`, w.found.length ? w.found.map(r => `• ${r.subject} — ${r.from} · ${r.date}`).join('\n') : 'No encontré correos con esa descripción.');
    if (office.open === 'bandeja') renderPanel();
    if (ui.view === 'bandeja') renderView();
  }
  function autoInbox() {
    if (office.autoRunning || !HOST.mcp || !hasClaude() || !store.get('scanOk', false)) return;
    if (office.inbox && Date.now() - office.inbox.at < 2 * 3600e3) return;
    office.autoRunning = true; runInboxSummary(false).finally(() => { office.autoRunning = false; });
  }

  views.agencia.after = () => { loadPending().then(() => { renderOffice(); renderPanel(); }); renderOffice(); renderPanel(); autoInbox(); };

  // ---------------------------------------------------------------- Tareas (tus pendientes; nadie trabaja solo aquí)
  const MESES = { ene: 1, enero: 1, feb: 2, febrero: 2, mar: 3, marzo: 3, abr: 4, abril: 4, may: 5, mayo: 5, jun: 6, junio: 6, jul: 7, julio: 7, ago: 8, agosto: 8, sep: 9, sept: 9, septiembre: 9, oct: 10, octubre: 10, nov: 11, noviembre: 11, dic: 12, diciembre: 12 };
  const DIAS = { domingo: 0, lunes: 1, martes: 2, miercoles: 3, jueves: 4, viernes: 5, sabado: 6 };
  // Lee fecha y hora escritas en la tarea ("mañana a las 3 pm", "viernes", "15 de nov", "15/11").
  function parseWhen(text) {
    const n = norm(text), today = todayStr();
    let due = '', time = '';
    if (/\bpasado manana\b/.test(n)) due = addDays(today, 2);
    else if (/\bmanana\b/.test(n)) due = addDays(today, 1);
    else if (/\bhoy\b/.test(n)) due = today;
    let m = n.match(/\b(\d{1,2})\s*(?:de\s+)?(ene(?:ro)?|feb(?:rero)?|mar(?:zo)?|abr(?:il)?|may(?:o)?|jun(?:io)?|jul(?:io)?|ago(?:sto)?|sept?(?:iembre)?|oct(?:ubre)?|nov(?:iembre)?|dic(?:iembre)?)\b/);
    if (!due && m) { const y = Number(today.slice(0, 4)); let d = `${y}-${String(MESES[m[2]]).padStart(2, '0')}-${m[1].padStart(2, '0')}`; if (d < today) d = `${y + 1}${d.slice(4)}`; due = d; }
    m = n.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
    if (!due && m) { const y = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : Number(today.slice(0, 4)); due = `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
    m = n.match(/\b(?:el\s+|este\s+|proximo\s+)?(lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b/);
    if (!due && m) { const d = new Date(today + 'T12:00:00'); let add = (DIAS[m[1]] - d.getDay() + 7) % 7; if (add === 0) add = 7; due = addDays(today, add); }
    m = n.match(/\b(?:a\s+las?\s+)?(\d{1,2})(?::(\d{2}))?\s*(a\.?\s?m\.?|p\.?\s?m\.?|am|pm)\b/) || n.match(/\ba\s+las?\s+(\d{1,2})(?::(\d{2}))?\b/) || n.match(/\b(\d{1,2}):(\d{2})\b/);
    if (m) { let h = Number(m[1]); const mi = m[2] || '00'; const ap = (m[3] || '').replace(/[\s.]/g, ''); if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0; if (!ap && h < 7) h += 12; if (h < 24) time = `${String(h).padStart(2, '0')}:${mi}`; }
    return { due, time };
  }

  ui.tareas = { mode: 'lista', project: '', q: '', showDone: false };
  views.tareas = () => {
    const today = todayStr(), week = addDays(today, 7), t = ui.tareas;
    const q = norm(t.q);
    const mine = tasks.filter(x => !isComite(x) && (!t.project || x.project === t.project) && (!t.cat || (x.category || guessCat(x.title)) === t.cat) && (!q || norm(x.title + ' ' + (x.notes || '')).includes(q)));
    const open = mine.filter(x => x.status !== 'done');
    const sortD = (a, b) => ((a.due || '9') + (a.time || '')).localeCompare((b.due || '9') + (b.time || ''));
    const sec = (title, list, cls = '') => list.length ? `<h2 class="${cls}">${title} <span class="count">${list.length}</span></h2>${list.sort(sortD).map(taskRow).join('')}` : '';
    let body;
    if (t.mode === 'tablero') {
      const cols = [['todo', 'Por hacer'], ['doing', 'En curso'], ['done', 'Hecho']];
      body = `<div class="board three">${cols.map(([k, l]) => { const items = mine.filter(x => (k === 'todo' ? ['todo', 'review'].includes(x.status) : x.status === k)); return `<div class="column" data-status="${k}"><h3>${l}<span>${items.length}</span></h3>${items.sort(sortD).map(taskRow).join('')}</div>`; }).join('')}</div>`;
    } else {
      body = (sec('⚠️ Vencidas', open.filter(x => x.due && x.due < today), 'red-t') + sec('Hoy', open.filter(x => x.due === today)) +
        sec('Próximos 7 días', open.filter(x => x.due > today && x.due <= week)) + sec('Más adelante', open.filter(x => x.due > week)) +
        sec('Sin fecha', open.filter(x => !x.due))) || '<div class="empty">No tienes tareas pendientes. Escribe arriba la primera.</div>';
      const done = mine.filter(x => x.status === 'done').sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
      if (done.length) body += `<button class="btn btn-ghost btn-sm" id="tgDone" style="margin-top:12px">${t.showDone ? 'Ocultar' : 'Ver'} hechas (${done.length})</button>${t.showDone ? done.slice(0, 40).map(taskRow).join('') : ''}`;
    }
    return `<h1>Tareas</h1>
      <p class="sub">Elige qué vas a registrar, escríbelo y pulsa Agregar.</p>
      <form id="quickTask" class="quick">
        <div class="kind-seg">${Object.entries(DEST).map(([k, d]) => `<button type="button" class="${(t.kind || 'tarea') === k ? 'active' : ''}" data-kind="${k}">${d.ico} ${d.label}</button>`).join('')}</div>
        <div class="cmd-main"><span class="cmd-ico">＋</span><textarea name="text" rows="1" placeholder="${(t.kind || 'tarea') === 'tarea' ? 'Escribe una tarea… (ej.: llamar a la constructora el viernes a las 10 am)' : (t.kind === 'alianza' ? 'Tema para el Comité Alianza…' : 'Tema para el comité con la constructora…')}" aria-label="Nuevo registro"></textarea><button class="btn btn-gold">Agregar</button></div>
        ${(t.kind || 'tarea') !== 'tarea' ? `<div class="quick-fields">
          <label>Proyecto${t.kind === 'constructora' ? ' (obligatorio)' : ''}<select name="project"><option value="">${t.kind === 'constructora' ? 'Elige…' : 'Detectar'}</option>${projects.map(p => `<option ${t.kind === 'constructora' && p === t.lastProject ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select></label>
          <label>Responsable<input name="responsable" placeholder="Opcional"></label>
          <label>Categoría<select name="category"><option value="">Detectar</option>${catOptions('')}</select></label>
        </div>` : `<div class="quick-fields">
          <label>Proyecto<select name="project"><option value="">Detectar</option>${projects.map(p => `<option>${esc(p)}</option>`).join('')}</select></label>
          <label>Fecha<input type="date" name="due" min="2020-01-01" max="2099-12-31"></label>
          <label>Hora<input type="time" name="time"></label>
          <label>Aviso<select name="remind"><option value="auto">Automático</option><option value="">Sin aviso</option><option value="0">A la hora</option><option value="30">30 min antes</option><option value="120">2 horas antes</option><option value="1440">1 día antes</option></select></label>
          <label>Categoría<select name="category"><option value="">Detectar</option>${catOptions('')}</select></label>
          <label>Prioridad<select name="priority"><option value="media">Media</option><option value="alta">Alta</option><option value="baja">Baja</option></select></label>
        </div>`}
      </form>
      ${(() => { const o = comiteItems().filter(x => x.estado !== 'resuelto'); const c = o.filter(x => cmtDest(x) === 'constructora').length, a = o.length - c; return o.length ? `<button class="cmt-strip" id="goCmt">🗂️ Temas de comité abiertos: <b>${c}</b> con constructora · <b>${a}</b> Alianza <span>Ver Comité →</span></button>` : ''; })()}
      <div class="toolbar tareas-bar">
        <div class="seg seg-sm"><button class="${t.mode === 'lista' ? 'active' : ''}" data-mode="lista">Lista</button><button class="${t.mode === 'tablero' ? 'active' : ''}" data-mode="tablero">Tablero</button></div>
        <select id="tCat"><option value="">Todas las categorías</option>${CAT_KEYS.map(k => `<option value="${k}" ${k === t.cat ? 'selected' : ''}>${CATS[k].ico} ${esc(CATS[k].label)}</option>`).join('')}</select>
        <select id="tProject"><option value="">Todos los proyectos</option>${projects.map(p => `<option ${p === t.project ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>
        <input id="tQ" placeholder="Buscar…" value="${esc(t.q)}">
        <span class="spacer"></span>
        <button class="btn btn-ghost btn-sm" id="btnIcsAll">📅 Exportar al calendario</button>
        ${!HOST_FRAME && 'Notification' in window && Notification.permission !== 'granted' ? '<button class="btn btn-ghost btn-sm" id="btnNotif">🔔 Activar avisos</button>' : ''}
      </div>
      ${body}`;
  };
  views.tareas.after = root => {
    bindTaskEvents(root);
    const f = $('#quickTask', root), ta = f.text;
    const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 200) + 'px'; };
    const isTask = (ui.tareas.kind || 'tarea') === 'tarea';
    root.querySelectorAll('[data-kind]').forEach(b => b.onclick = () => { const keep = ta.value; ui.tareas.kind = b.dataset.kind; renderView(); const n = $('#quickTask textarea'); n.value = keep; n.focus(); });
    const gc = $('#goCmt', root); if (gc) gc.onclick = () => setView('comite');
    ta.oninput = () => { grow(); if (!isTask) return; const w = parseWhen(ta.value); if (w.due && !f.due.dataset.touched) f.due.value = w.due; if (w.time && !f.time.dataset.touched) f.time.value = w.time; };
    if (isTask) { f.due.oninput = () => f.due.dataset.touched = '1'; f.time.oninput = () => f.time.dataset.touched = '1'; }
    ta.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); f.requestSubmit(); } };
    f.onsubmit = e => {
      e.preventDefault();
      const text = ta.value.trim(); if (!text) return ta.focus();
      if (!isTask) {
        const kind = ui.tareas.kind, project = f.project.value || matchProject(text);
        if (kind === 'constructora' && (!project || project === 'General / AGI')) { f.project.focus(); return toast('Elige el proyecto del comité con constructora.'); }
        const nt = newComite({ title: text, project, comite: kind, responsable: f.responsable.value.trim(), category: f.category.value });
        ui.tareas.lastProject = f.project.value;
        toast(`Agregado al ${comiteOf(nt)}.`); renderView(); setTimeout(() => $('#quickTask textarea')?.focus(), 0); return;
      }
      const w = parseWhen(text), due = f.due.value || w.due, time = f.time.value || w.time;
      if (due && !validDay(due)) return toast('La fecha no es válida. Revisa el año.');
      const remind = f.remind.value === 'auto' ? (due ? (time ? '30' : '0') : '') : f.remind.value;
      tasks.push({ id: uid(), created: Date.now(), status: 'todo', title: text.split('\n')[0].slice(0, 160), notes: text.includes('\n') ? text : '', project: f.project.value || matchProject(text), category: f.category.value || guessCat(text), priority: f.priority.value, due, time, remind });
      saveTasks(); toast(due ? `Tarea guardada para ${fmtDate(due)}${time ? ' a las ' + time : ''}${remind !== '' ? ' con aviso' : ''}.` : 'Tarea guardada.');
      renderView(); setTimeout(() => { const t2 = $('#quickTask textarea'); if (t2) t2.focus(); }, 0);
    };
    root.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { ui.tareas.mode = b.dataset.mode; renderView(); });
    $('#tProject', root).onchange = e => { ui.tareas.project = e.target.value; renderView(); };
    $('#tCat', root).onchange = e => { ui.tareas.cat = e.target.value; renderView(); };
    const q = $('#tQ', root); q.oninput = e => { ui.tareas.q = e.target.value; renderView(); const n = $('#tQ'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); };
    const td = $('#tgDone', root); if (td) td.onclick = () => { ui.tareas.showDone = !ui.tareas.showDone; renderView(); };
    $('#btnIcsAll', root).onclick = () => { const list = tasks.filter(x => x.status !== 'done' && x.due); if (!list.length) return toast('No hay tareas con fecha.'); downloadIcs(list, 'tareas-alianza.ics'); };
    const bn = $('#btnNotif', root); if (bn) bn.onclick = async () => { await Notification.requestPermission(); renderView(); };
    root.querySelectorAll('.task').forEach(el => el.addEventListener('dragstart', e => e.dataTransfer.setData('text/plain', el.dataset.id)));
    root.querySelectorAll('.column').forEach(col => {
      col.addEventListener('dragover', e => { e.preventDefault(); col.classList.add('drag-over'); });
      col.addEventListener('dragleave', () => col.classList.remove('drag-over'));
      col.addEventListener('drop', e => { e.preventDefault(); const x = tasks.find(y => y.id === e.dataTransfer.getData('text/plain')); if (x) { x.status = col.dataset.status; if (x.status === 'done') x.doneAt = Date.now(); saveTasks(); renderView(); } });
    });
    root.querySelectorAll('[data-team]').forEach(b => b.onclick = e => { e.stopPropagation(); sendTaskToTeam(b.dataset.team); });
  };
  // Lleva una tarea al equipo: si tiene agente, Valeria se la pasa directo a ese agente.
  function workOnTask(id) {
    const t = tasks.find(x => x.id === id); if (!t) return;
    if (t.status === 'todo') { t.status = 'doing'; saveTasks(); }
    if (!isOfficeView()) setView('inicio');
    if (t.agent === 'bandeja') { office.work.bandeja.query = t.title; openAgent('bandeja', true); return; }
    office.work.coordinacion = { text: `${t.title}${t.notes ? '\n' + t.notes : ''}\n\n`, project: t.project, taskId: t.id, to: t.agent && t.agent !== 'coordinacion' ? t.agent : '' };
    openAgent('coordinacion', true);
    setTimeout(() => { const ta = $('#panel textarea'); if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); } }, 50);
    toast(t.agent && t.agent !== 'coordinacion' ? `Revisa el encargo y envíaselo a ${AGENTS[t.agent].name}.` : 'Explícale a Valeria qué necesitas y envíalo.');
  }
  function sendTaskToTeam(id) { workOnTask(id); }

  // Compone la pieza: fondo (IA o plantilla) + logos originales sin alterar + textos.
  async function runDesigner(fd) {
    const W = 1080, H = 1350;
    const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    const loadImg = src => new Promise((ok, ko) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => ko(new Error('No se pudo cargar una imagen.')); i.src = src; });

    ctx.fillStyle = BRAND.blanco; ctx.fillRect(0, 0, W, H);
    const imgH = 560;
    if (fd.useAI) {
      const prompt = `Fotografía/ilustración profesional para comunicado de administración residencial en Colombia: ${fd.escena || fd.titulo}. Estilo limpio, elegante y luminoso, con tonos azul institucional (#1A3867), dorado (#95762F) y blanco. SIN texto, SIN letras, SIN logotipos, SIN marcas de agua.`;
      const bg = await loadImg(await askOpenAIImage(prompt));
      const s = Math.max(W / bg.width, imgH / bg.height);
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, imgH); ctx.clip();
      ctx.drawImage(bg, (W - bg.width * s) / 2, (imgH - bg.height * s) / 2, bg.width * s, bg.height * s);
      ctx.restore();
    } else {
      const g = ctx.createLinearGradient(0, 0, W, imgH);
      g.addColorStop(0, BRAND.azul); g.addColorStop(1, '#2B5297');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, imgH);
    }
    ctx.fillStyle = BRAND.dorado; ctx.fillRect(0, imgH, W, 10);

    // Título
    ctx.fillStyle = BRAND.azul; ctx.font = '700 58px Inter, sans-serif';
    let y = wrap(ctx, (fd.titulo || '').toUpperCase(), 80, imgH + 100, W - 160, 66);
    ctx.fillStyle = BRAND.dorado; ctx.fillRect(80, y - 30, 120, 6);
    // Cuerpo
    ctx.fillStyle = '#14213D'; ctx.font = '400 34px Inter, sans-serif';
    y = (fd.texto || '').split('\n').reduce((yy, line) => wrap(ctx, line, 80, yy + 10, W - 160, 46), y + 30);

    // Franja inferior con logos originales (proporción intacta, sin filtros)
    const barH = 170;
    ctx.fillStyle = BRAND.azul; ctx.fillRect(0, H - barH, W, barH);
    ctx.fillStyle = BRAND.dorado; ctx.fillRect(0, H - barH, W, 6);
    const chosen = logos.filter(l => l.project === fd.project).slice(0, 2);
    let x = 70;
    for (const l of chosen) {
      const img = await loadImg(l.dataUrl);
      const maxH = 110, maxW = 220, s = Math.min(maxH / img.height, maxW / img.width);
      const w = img.width * s, h = img.height * s;
      // Fondo blanco detrás para respetar los colores originales del logo
      ctx.fillStyle = BRAND.blanco; roundRect(ctx, x - 12, H - barH / 2 - h / 2 - 12 + 3, w + 24, h + 24, 14); ctx.fill();
      ctx.drawImage(img, x, H - barH / 2 - h / 2 + 3, w, h);
      x += w + 60;
    }
    // Logo oficial de Alianza a la derecha, sobre tarjeta blanca
    try {
      const lg = await loadImg(ALZ_LOGO), lw = 340, lh = lg.height * lw / lg.width;
      ctx.fillStyle = BRAND.blanco; roundRect(ctx, W - 70 - lw - 18, H - barH / 2 - lh / 2 - 14 + 3, lw + 36, lh + 28, 14); ctx.fill();
      ctx.drawImage(lg, W - 70 - lw, H - barH / 2 - lh / 2 + 3, lw, lh);
    } catch {
      ctx.fillStyle = '#E9D9AE'; ctx.font = '500 26px Inter, sans-serif'; ctx.textAlign = 'right';
      ctx.fillText('Alianza Grupo Inmobiliario', W - 70, H - barH / 2 + 10); ctx.textAlign = 'left';
    }

    if (y > H - barH - 20) toast('El texto es largo: considera acortarlo para lectura en celular.');
    if (!chosen.length) toast('La pieza lleva el logo de Alianza; el del proyecto no está guardado (agrégalo desde Correo o súbelo).');
    return canvas.toDataURL('image/png');
  }

  function wrap(ctx, text, x, y, maxW, lh) {
    const words = String(text).split(/\s+/); let line = '';
    for (const w of words) {
      const test = line ? line + ' ' + w : w;
      if (ctx.measureText(test).width > maxW && line) { ctx.fillText(line, x, y); line = w; y += lh; } else line = test;
    }
    if (line) { ctx.fillText(line, x, y); y += lh; }
    return y;
  }
  function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

  // ================================================================ v6: Tareas · Comité · Proyectos · Correo
  // Categorías de las actividades importantes de cada proyecto.
  const CATS = {
    presupuesto: { label: 'Presupuesto y contabilidad', ico: '💰', re: /presupuest|contab|cuenta[s]? de cobro|factur|activos menores|recaudo|cartera|cuota/ },
    asambleas: { label: 'Asambleas y consejo', ico: '🏛️', re: /asamblea|consejo|acta de asamblea|personer|representaci[oó]n legal|citaci[oó]n|comit[eé] de convivencia/ },
    entregas: { label: 'Entregas y pólizas', ico: '📑', re: /entrega|p[oó]liza|contrato|mantenimiento|seguro|zonas comunes|acta de entrega/ },
    peticiones: { label: 'Derechos de petición', ico: '⚖️', re: /derecho de petici|petici[oó]n|tutela|pqr|queja|reclamo/ },
    otros: { label: 'Otros', ico: '📌', re: /$^/ }
  };
  const CAT_KEYS = Object.keys(CATS);
  const guessCat = text => { const n = norm(text); return CAT_KEYS.find(k => k !== 'otros' && CATS[k].re.test(n)) || 'otros'; };
  const catOptions = sel => CAT_KEYS.map(k => `<option value="${k}" ${k === sel ? 'selected' : ''}>${CATS[k].ico} ${CATS[k].label}</option>`).join('');
  const isComite = t => t.kind === 'comite';
  const generalTasks = () => tasks.filter(t => !isComite(t));
  const comiteItems = () => tasks.filter(isComite);
  // Cada tema va al Comité Alianza (interno) o al comité con la constructora del proyecto.
  const cmtDest = t => t.comite || (t.project && t.project !== 'General / AGI' ? 'constructora' : 'alianza');
  const comiteOf = t => cmtDest(t) === 'constructora' && t.project && t.project !== 'General / AGI' ? `Comité constructora · ${t.project}` : 'Comité Alianza';
  const DEST = { tarea: { label: 'Tarea', ico: '✓' }, constructora: { label: 'Comité constructora', ico: '🏗️' }, alianza: { label: 'Comité Alianza', ico: '🤝' } };
  function newComite({ title, project, comite, responsable = '', category = '' }) {
    const t = { id: uid(), kind: 'comite', comite, created: Date.now(), title: title.slice(0, 200), project: project || 'General / AGI', responsable, category: category || guessCat(title), estado: 'pendiente', status: 'todo', history: [{ t: Date.now(), type: 'creado', text: 'Tema creado' }] };
    tasks.push(t); saveTasks(); return t;
  }

  // Semáforo de los temas de comité
  const CST = {
    pendiente: { label: 'Pendiente', color: '#C99A2E', bg: '#FBF3DE' },
    curso: { label: 'En curso', color: '#2B5297', bg: '#E8EEF8' },
    sinrespuesta: { label: 'Sin respuesta', color: '#B3261E', bg: '#FBE9E7' },
    resuelto: { label: 'Resuelto', color: '#2E7D4F', bg: '#E6F4EC' }
  };
  const lastAvance = t => (t.history || []).filter(h => h.type !== 'creado').slice(-1)[0];
  const daysSince = ts => Math.floor((Date.now() - ts) / 864e5);

  // ---------------------------------------------------------------- Vista Comité
  ui.comite = { which: '', estado: 'abiertos', q: '' };
  views.comite = () => {
    const c = ui.comite, q = norm(c.q);
    const items = comiteItems();
    const comites = [...new Set(items.map(comiteOf))].sort((a, b) => a === 'Comité Alianza' ? -1 : b === 'Comité Alianza' ? 1 : a.localeCompare(b, 'es'));
    const list = items.filter(t => (!c.only || cmtDest(t) === c.only) && (!c.which || comiteOf(t) === c.which) &&
      (c.estado === 'todos' || (c.estado === 'abiertos' ? t.estado !== 'resuelto' : t.estado === c.estado)) &&
      (!q || norm(t.title + ' ' + (t.responsable || '') + ' ' + (t.history || []).map(h => h.text).join(' ')).includes(q)));
    const order = { sinrespuesta: 0, pendiente: 1, curso: 2, resuelto: 3 };
    list.sort((a, b) => (order[a.estado] ?? 1) - (order[b.estado] ?? 1) || (lastAvance(a)?.t || a.created) - (lastAvance(b)?.t || b.created));
    const groups = {};
    list.forEach(t => (groups[comiteOf(t)] = groups[comiteOf(t)] || []).push(t));
    const counts = Object.fromEntries(Object.keys(CST).map(k => [k, items.filter(t => (!c.which || comiteOf(t) === c.which) && t.estado === k).length]));
    return `<div class="page-head"><span class="tc-ico" style="background:${c.only === 'alianza' ? '#5B3E8C' : '#95762F'}">${c.only === 'alianza' ? '🤝' : c.only === 'constructora' ? '🏗️' : '🗂️'}</span><div><h1>${c.only === 'alianza' ? 'Comité Alianza' : c.only === 'constructora' ? 'Comité con constructora' : 'Comité'}</h1></div></div>
      <p class="sub">Temas para llevar al <b>Comité Alianza</b> o al <b>comité con la constructora</b> de cada proyecto.</p>
      <form id="cmtAdd" class="quick">
        <div class="kind-seg">${['constructora', 'alianza'].map(k => `<button type="button" class="${(ui.comite.dest || 'constructora') === k ? 'active' : ''}" data-dest="${k}">${DEST[k].ico} ${DEST[k].label}</button>`).join('')}</div>
        <div class="cmd-main"><span class="cmd-ico">＋</span><textarea name="title" rows="1" placeholder="Nuevo tema para comité…" aria-label="Nuevo tema para comité"></textarea><button class="btn btn-gold">Agregar</button></div>
        <div class="quick-fields">
          <label>Proyecto<select name="project"><option value="">Detectar</option>${projects.map(p => `<option>${esc(p)}</option>`).join('')}</select></label>
          <label>Responsable<input name="responsable" placeholder="Opcional"></label>
          <label>Categoría<select name="category"><option value="">Detectar</option>${catOptions('')}</select></label>
        </div>
      </form>
      <div class="sema-row">${Object.entries(CST).map(([k, s]) => `<button class="sema ${c.estado === k ? 'active' : ''}" data-est="${k}" style="--c:${s.color};--bg:${s.bg}"><span class="dot" style="background:${s.color}"></span>${s.label} <b>${counts[k]}</b></button>`).join('')}
        <button class="sema ${c.estado === 'abiertos' ? 'active' : ''}" data-est="abiertos">Abiertos</button><button class="sema ${c.estado === 'todos' ? 'active' : ''}" data-est="todos">Todos</button></div>
      <div class="toolbar tareas-bar">
        <select id="cWhich"><option value="">Todos los comités</option>${comites.map(x => `<option ${x === c.which ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>
        <input id="cQ" placeholder="Buscar en temas y avances…" value="${esc(c.q)}">
        <span class="spacer"></span>
        <button class="btn btn-ghost btn-sm" id="cPull" title="Traer correos con la etiqueta PENDIENTES COMITE">✉️ Traer de Gmail</button>
        <button class="btn btn-ghost btn-sm" data-exp="xlsx">⬇️ Excel</button><button class="btn btn-ghost btn-sm" data-exp="pdf">⬇️ PDF</button><button class="btn btn-ghost btn-sm" data-exp="txt">📋 Texto</button>
      </div>
      ${store.get('comite.pulledAt', 0) ? `<p class="sub" style="margin:-4px 0 8px;font-size:12px">Etiqueta «PENDIENTES COMITE» revisada ${esc(ago(store.get('comite.pulledAt', 0)))}.</p>` : ''}
      ${list.length ? Object.entries(groups).map(([g, arr]) => `<h2>${esc(g)} <span class="count">${arr.length}</span></h2>${arr.map(cmtCard).join('')}`).join('') : '<div class="empty">No hay temas con estos filtros. Escribe arriba el primero o tráelos de Gmail.</div>'}`;
  };
  function cmtCard(t) {
    const s = CST[t.estado] || CST.pendiente, la = lastAvance(t), n = (t.history || []).filter(h => h.type !== 'creado').length;
    const stale = t.estado !== 'resuelto' && daysSince(la ? la.t : t.created) >= 14;
    return `<div class="cmt-card" data-cmt="${esc(t.id)}" style="--c:${s.color}" tabindex="0" role="button">
      <div class="cmt-top"><span class="sema-pill" style="background:${s.bg};color:${s.color}"><span class="dot" style="background:${s.color}"></span>${s.label}</span>
        <span class="chip">${esc(t.project || 'General / AGI')}</span>${t.category && t.category !== 'otros' ? `<span class="chip">${CATS[t.category].ico} ${esc(CATS[t.category].label)}</span>` : ''}
        ${t.responsable ? `<span class="chip gold">👤 ${esc(t.responsable)}</span>` : ''}${t.mail ? '<span title="Viene de Gmail">✉️</span>' : ''}</div>
      <b class="cmt-title">${esc(t.title)}</b>
      <p class="cmt-last">${la ? `<time>${esc(fmtDate(ymd(new Date(la.t).toISOString())))}</time> ${esc(la.text.slice(0, 160))}` : '<span class="sub">Sin avances todavía.</span>'}</p>
      <div class="cmt-foot"><small>${n} ${n === 1 ? 'avance' : 'avances'}${(t.presentado || []).length ? ` · presentado ${t.presentado.length} ${t.presentado.length === 1 ? 'vez' : 'veces'}` : ''}</small>${stale ? `<small class="red-t">Sin avance hace ${daysSince(la ? la.t : t.created)} días</small>` : ''}</div>
    </div>`;
  }
  views.comite.after = root => {
    const f = $('#cmtAdd', root), ta = f.title;
    ta.oninput = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 160) + 'px'; };
    ta.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); f.requestSubmit(); } };
    f.onsubmit = e => {
      e.preventDefault(); const title = ta.value.trim(); if (!title) return ta.focus();
      const project = f.project.value || matchProject(title), comite = ui.comite.dest || 'constructora';
      if (comite === 'constructora' && project === 'General / AGI') return toast('Elige el proyecto: el comité con constructora es de un proyecto.');
      const nt = newComite({ title, project, comite, responsable: f.responsable.value.trim(), category: f.category.value });
      toast(`Agregado al ${comiteOf(nt)}.`); renderView(); setTimeout(() => $('#cmtAdd textarea')?.focus(), 0);
    };
    root.querySelectorAll('[data-est]').forEach(b => b.onclick = () => { ui.comite.estado = b.dataset.est; renderView(); });
    root.querySelectorAll('[data-dest]').forEach(b => b.onclick = () => { ui.comite.dest = b.dataset.dest; root.querySelectorAll('[data-dest]').forEach(x => x.classList.toggle('active', x === b)); });
    $('#cWhich', root).onchange = e => { ui.comite.which = e.target.value; renderView(); };
    const q = $('#cQ', root); q.oninput = e => { ui.comite.q = e.target.value; renderView(); const n = $('#cQ'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); };
    root.querySelectorAll('[data-cmt]').forEach(el => { el.onclick = () => openComite(el.dataset.cmt); el.onkeydown = e => { if (e.key === 'Enter') openComite(el.dataset.cmt); }; });
    root.querySelectorAll('[data-exp]').forEach(b => b.onclick = () => exportComite(b.dataset.exp));
    $('#cPull', root).onclick = () => pullComiteLabel(true);
    if (Date.now() - store.get('comite.pulledAt', 0) > 3600e3) pullComiteLabel(false);
  };

  // Detalle de un tema de comité, con historial de avances
  function openComite(id) {
    const t = tasks.find(x => x.id === id); if (!t) return;
    const d = $('#viewDialog');
    const hist = (t.history || []).slice().reverse();
    d.innerHTML = `<div class="vd cmt-detail">
      <header><div class="cmt-top"><span class="sema-pill" style="background:${(CST[t.estado] || CST.pendiente).bg};color:${(CST[t.estado] || CST.pendiente).color}">${(CST[t.estado] || CST.pendiente).label}</span><span class="chip">${esc(comiteOf(t))}</span></div><button class="p-close" id="cdClose" aria-label="Cerrar">×</button></header>
      <form id="cdForm" class="workspace">
        <label>Tema<textarea name="title" rows="2">${esc(t.title)}</textarea></label>
        <div class="row"><label>Proyecto<select name="project">${projects.map(p => `<option ${p === t.project ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select></label>
          <label>Responsable<input name="responsable" value="${esc(t.responsable || '')}" placeholder="Opcional"></label></div>
        <div class="row"><label>Categoría<select name="category">${catOptions(t.category || 'otros')}</select></label>
          <label>Comité<select name="comite"><option value="constructora" ${cmtDest(t) === 'constructora' ? 'selected' : ''}>🏗️ Con la constructora</option><option value="alianza" ${cmtDest(t) === 'alianza' ? 'selected' : ''}>🤝 Alianza</option></select></label>
          <label>Estado<select name="estado">${Object.entries(CST).map(([k, s]) => `<option value="${k}" ${k === (t.estado || 'pendiente') ? 'selected' : ''}>${s.label}</option>`).join('')}</select></label></div>
      </form>
      <div class="toolbar"><button class="btn btn-primary btn-sm" id="cdPresent">✓ Presentado hoy en comité</button>${t.mail?.url ? `<a class="btn btn-ghost btn-sm" target="_blank" rel="noopener" href="${esc(t.mail.url)}">Abrir correo de origen</a>` : ''}<span class="spacer"></span><button class="btn btn-ghost btn-sm danger" id="cdDel">Eliminar tema</button></div>
      <h4>Nuevo avance</h4>
      <form id="avForm" class="workspace av-form">
        <textarea name="avance" rows="3" placeholder="¿Qué se dijo o qué avanzó? (puedes dictarlo)"></textarea>
        ${micBtn('avance', '🎤 Dictar avance')}
        <div class="av-tools">
          <label class="btn btn-ghost btn-sm file-btn">📎 Adjuntar<input type="file" name="files" multiple accept="image/*,.pdf,.docx,.xlsx,.xls,.txt" hidden></label>
          <button type="button" class="btn btn-ghost btn-sm" id="avMailBtn">✉️ Desde un correo</button>
          <span class="spacer"></span><button class="btn btn-gold btn-sm">Guardar avance</button>
        </div>
        <div id="avFiles"></div>
        <div id="avMail" hidden><div class="find-mini"><input name="mq" placeholder="¿Qué correo? (remitente, tema…)"><button type="button" class="btn btn-primary btn-sm" id="avMailGo">Buscar</button></div><div id="avMailRes"></div></div>
      </form>
      <h4>Historial</h4>
      <ol class="timeline">${hist.map(h => `<li class="tl-${h.type || 'avance'}"><time>${esc(new Date(h.t).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric', timeZone: TZ }))}</time>
        <div>${h.type === 'presentado' ? '<b>Presentado en comité</b>' : h.type === 'estado' ? `<b>${esc(h.text)}</b>` : esc(h.text)}
        ${(h.files || []).map(f => `<a class="att" href="${esc(f.url)}" target="_blank" rel="noopener">📎 ${esc(f.name)}</a>`).join('')}
        ${h.mail ? `<a class="att" href="${esc(h.mail.url)}" target="_blank" rel="noopener">✉️ ${esc(h.mail.subject)}</a>` : ''}</div></li>`).join('')}</ol>
    </div>`;
    if (!d.open) d.showModal();
    const pending = { files: [], mail: null };
    const save = () => {
      const f = $('#cdForm', d);
      const before = t.estado;
      Object.assign(t, { title: f.title.value.trim() || t.title, project: f.project.value, responsable: f.responsable.value.trim(), category: f.category.value, estado: f.estado.value, comite: f.comite.value });
      t.status = t.estado === 'resuelto' ? 'done' : 'todo'; if (t.estado === 'resuelto' && before !== 'resuelto') t.doneAt = Date.now();
      if (before !== t.estado) (t.history = t.history || []).push({ t: Date.now(), type: 'estado', text: `Estado: ${CST[t.estado].label}` });
      saveTasks();
    };
    $('#cdForm', d).onchange = () => { save(); };
    $('#cdClose', d).onclick = () => { save(); d.close(); renderView(); };
    d.onclose = () => renderView();
    $('#cdPresent', d).onclick = () => { save(); t.presentado = [...(t.presentado || []), todayStr()]; (t.history = t.history || []).push({ t: Date.now(), type: 'presentado', text: 'Presentado en comité' }); saveTasks(); openComite(id); toast('Registrado como presentado hoy.'); };
    $('#cdDel', d).onclick = e => confirmClick(e.currentTarget, '¿Seguro? Toca otra vez', () => { tasks = tasks.filter(x => x.id !== id); saveTasks(); d.close(); });
    bindMics(d);
    const av = $('#avForm', d);
    const paintFiles = () => { $('#avFiles', d).innerHTML = [...pending.files.map((f, i) => `<span class="chip">📎 ${esc(f.name)} <button type="button" class="link-btn" data-rmf="${i}">×</button></span>`), pending.mail ? `<span class="chip">✉️ ${esc(pending.mail.subject)} <button type="button" class="link-btn" data-rmm>×</button></span>` : ''].join(' ');
      d.querySelectorAll('[data-rmf]').forEach(b => b.onclick = () => { pending.files.splice(Number(b.dataset.rmf), 1); paintFiles(); });
      const rm = d.querySelector('[data-rmm]'); if (rm) rm.onclick = () => { pending.mail = null; paintFiles(); }; };
    av.files.onchange = async () => {
      for (const file of [...av.files.files]) {
        try {
          if (HOST.assets) { const a = await HOST.assets.upload(file); pending.files.push({ name: file.name, url: a.url, assetId: a.id }); }
          else if (file.size < 700 * 1024) pending.files.push({ name: file.name, url: await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(file); }) });
          else toast(`${file.name} es muy grande para guardarlo en esta versión (máx. 700 KB).`);
        } catch (e) { toast(`${file.name}: no se pudo adjuntar.`); }
      }
      av.files.value = ''; paintFiles();
    };
    $('#avMailBtn', d).onclick = () => { $('#avMail', d).hidden = !$('#avMail', d).hidden; av.mq.focus(); };
    $('#avMailGo', d).onclick = async () => {
      const qv = av.mq.value.trim(); if (!qv) return;
      const res = $('#avMailRes', d); res.innerHTML = '<p class="sub">Buscando…</p>';
      try {
        const rows = await mailSearch(qv);
        res.innerHTML = rows.length ? rows.map((r, i) => `<button type="button" class="found-row pick" data-pick="${i}"><b>${esc(r.subject)}</b><small>${esc(r.from)} · ${esc(r.date)}</small></button>`).join('') : '<p class="sub">No encontré correos con esa descripción.</p>';
        res.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => { const r = rows[Number(b.dataset.pick)]; pending.mail = { subject: r.subject, url: r.url, from: r.from, date: r.date }; if (!av.avance.value.trim()) av.avance.value = `Correo de ${r.from} (${r.date}): ${r.snippet}`; $('#avMail', d).hidden = true; paintFiles(); });
      } catch (e) { res.innerHTML = `<p class="sub">${esc(e?.code ? mcpMsg(e) : (e.message || 'No se pudo buscar.'))}</p>`; }
    };
    av.onsubmit = e => {
      e.preventDefault(); save();
      const text = av.avance.value.trim(); if (!text && !pending.files.length && !pending.mail) return toast('Escribe el avance o adjunta algo.');
      (t.history = t.history || []).push({ t: Date.now(), type: 'avance', text: text || (pending.mail ? 'Correo relacionado' : 'Adjunto'), files: pending.files, mail: pending.mail });
      if (t.estado === 'pendiente') t.estado = 'curso';
      saveTasks(); openComite(id); toast('Avance guardado.');
    };
  }

  // Búsqueda directa en Gmail (solo lectura) para vincular correos
  async function mailSearch(q) {
    if (!HOST.mcp) throw new Error(HOST_FRAME ? 'Gmail se está conectando; intenta en un momento.' : 'Vincular correos funciona en la versión publicada en claude.ai.');
    let queries = [q];
    if (hasClaude()) { try { const j = parseJson(await askClaude(`Convierte la descripción de un correo en búsquedas de Gmail. Hoy es ${todayStr()}. Usa operadores (from:, subject:, after:YYYY/MM/DD) solo si la descripción los sugiere. Responde SOLO JSON: {"queries":["precisa","más amplia"]}`, q)); if (Array.isArray(j.queries) && j.queries.length) queries = [...j.queries.slice(0, 2), q]; } catch { } }
    for (const query of queries) {
      const r = await HOST.mcp.callTool(GMAIL, 'search_threads', { query, pageSize: 8, view: 'THREAD_VIEW_SUMMARY' });
      const rows = threadRows((r.payload && r.payload.threads) || []);
      if (rows.length) return rows;
    }
    return [];
  }

  // Correos con la etiqueta PENDIENTES COMITE → temas de comité (sin duplicar)
  async function pullComiteLabel(manual) {
    if (!HOST.mcp) { if (manual) toast(HOST_FRAME ? 'Gmail se está conectando; intenta en un momento.' : 'Traer de Gmail funciona en la versión publicada en claude.ai.'); return; }
    if (!manual && !store.get('scanOk', false)) return;
    if (office.pulling) return; office.pulling = true;
    try {
      const r = await HOST.mcp.callTool(GMAIL, 'search_threads', { query: 'label:pendientes-comite', pageSize: 50, view: 'THREAD_VIEW_SUMMARY' });
      const rows = threadRows((r.payload && r.payload.threads) || []);
      const known = new Set(comiteItems().map(t => t.mail?.id).filter(Boolean));
      const nuevos = rows.filter(x => !known.has(x.id));
      nuevos.forEach(x => {
        const title = x.subject.replace(/^(re|rv|fw|fwd)\s*:\s*/gi, '').trim();
        const pj = matchProject(x.subject + ' ' + x.snippet);
        tasks.push({ id: uid(), kind: 'comite', comite: pj === 'General / AGI' ? 'alianza' : 'constructora', created: Date.now(), title, project: pj, responsable: '', category: guessCat(x.subject + ' ' + x.snippet), estado: 'pendiente', status: 'todo', mail: { id: x.id, url: x.url, subject: x.subject },
          history: [{ t: Date.now(), type: 'creado', text: 'Ingresó desde Gmail (etiqueta PENDIENTES COMITE)' }, { t: Date.now(), type: 'avance', text: `Correo de ${x.from} (${x.date}): ${x.snippet}`, mail: { subject: x.subject, url: x.url } }] });
      });
      if (nuevos.length) saveTasks();
      store.set('comite.pulledAt', Date.now()); store.set('scanOk', true);
      if (manual || nuevos.length) toast(nuevos.length ? `Entraron ${nuevos.length} ${nuevos.length === 1 ? 'tema' : 'temas'} desde «PENDIENTES COMITE».` : 'No hay correos nuevos en «PENDIENTES COMITE».');
      if (ui.view === 'comite') renderView();
    } catch (e) { if (manual) toast(e?.code ? mcpMsg(e) : (e.message || 'No se pudo leer Gmail.')); }
    office.pulling = false;
  }

  // Exportar la lista de comité visible (Excel, PDF o texto)
  function comiteRows() {
    const c = ui.comite;
    return comiteItems().filter(t => (!c.which || comiteOf(t) === c.which) && (c.estado === 'todos' || (c.estado === 'abiertos' ? t.estado !== 'resuelto' : t.estado === c.estado)))
      .sort((a, b) => comiteOf(a).localeCompare(comiteOf(b), 'es'))
      .map(t => { const la = lastAvance(t); return { comite: comiteOf(t), proyecto: t.project || 'General / AGI', tema: t.title, categoria: CATS[t.category || 'otros'].label, estado: (CST[t.estado] || CST.pendiente).label, responsable: t.responsable || '', ultimo: la ? la.text : '', fecha: la ? new Date(la.t).toLocaleDateString('es-CO', { timeZone: TZ }) : '', historial: (t.history || []).filter(h => h.type !== 'creado').map(h => `${new Date(h.t).toLocaleDateString('es-CO', { timeZone: TZ })}: ${h.text}`).join('\n') }; });
  }
  async function exportComite(kind) {
    const rows = comiteRows(); if (!rows.length) return toast('No hay temas para exportar con estos filtros.');
    const name = `comite-${(ui.comite.which || 'todos').replace(/\W+/g, '-').toLowerCase()}-${todayStr()}`;
    try {
      if (kind === 'txt') {
        let s = `TEMAS PARA COMITÉ — ${ui.comite.which || 'Todos los comités'}\n${new Date().toLocaleDateString('es-CO', { dateStyle: 'full', timeZone: TZ })}\n`;
        let g = '';
        rows.forEach((r, i) => { if (r.comite !== g) { g = r.comite; s += `\n■ ${g.toUpperCase()}\n`; } s += `\n${i + 1}. ${r.tema}\n   Estado: ${r.estado}${r.responsable ? ' · Responsable: ' + r.responsable : ''}${ui.comite.which ? '' : ' · Proyecto: ' + r.proyecto}\n${r.ultimo ? `   Último avance (${r.fecha}): ${r.ultimo}\n` : ''}`; });
        const d = $('#viewDialog');
        d.innerHTML = `<div class="vd"><header><b>Texto para correo o WhatsApp</b><button class="p-close" id="txClose">×</button></header><textarea class="tx-out" rows="16" readonly>${esc(s)}</textarea><div class="toolbar"><button class="btn btn-gold btn-sm" id="txCopy">Copiar</button></div></div>`;
        d.showModal(); $('#txClose', d).onclick = () => d.close();
        $('#txCopy', d).onclick = () => navigator.clipboard.writeText(s).then(() => toast('Copiado.'), () => { d.querySelector('textarea').select(); toast('Selecciona y copia el texto.'); });
        return;
      }
      if (kind === 'xlsx') {
        await loadScript(LIBS.xlsx[0]);
        const X = window.XLSX, ws = X.utils.json_to_sheet(rows.map(r => ({ 'Comité': r.comite, 'Proyecto': r.proyecto, 'Tema': r.tema, 'Categoría': r.categoria, 'Estado': r.estado, 'Responsable': r.responsable, 'Último avance': r.ultimo, 'Fecha último avance': r.fecha, 'Historial': r.historial })));
        ws['!cols'] = [18, 18, 50, 24, 14, 18, 60, 14, 80].map(w => ({ wch: w }));
        const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, 'Comité');
        const out = X.write(wb, { bookType: 'xlsx', type: 'array' });
        return saveFile(name + '.xlsx', new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      }
      if (kind === 'pdf') {
        await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
        await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js');
        const doc = new window.jspdf.jsPDF({ orientation: 'landscape', unit: 'pt', format: 'letter' });
        const W = doc.internal.pageSize.getWidth();
        doc.setFillColor(26, 56, 103); doc.rect(0, 0, W, 54, 'F'); doc.setFillColor(149, 118, 47); doc.rect(0, 54, W, 4, 'F');
        doc.setTextColor(255); doc.setFontSize(16); doc.text('Temas para comité', 30, 32);
        doc.setFontSize(10); doc.text(`${ui.comite.which || 'Todos los comités'} · ${new Date().toLocaleDateString('es-CO', { dateStyle: 'long', timeZone: TZ })}`, 30, 46);
        try {
          const lg = await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = ALZ_LOGO; });
          const cv = document.createElement('canvas'); cv.width = lg.width; cv.height = lg.height; cv.getContext('2d').drawImage(lg, 0, 0);
          const lw = 150, lh = lg.height * lw / lg.width;
          doc.setFillColor(255, 255, 255); doc.roundedRect(W - 30 - lw - 10, 27 - lh / 2 - 5, lw + 20, lh + 10, 5, 5, 'F');
          doc.addImage(cv.toDataURL('image/png'), 'PNG', W - 30 - lw, 27 - lh / 2, lw, lh);
        } catch { doc.text('Alianza Grupo Inmobiliario · Coordinación de Proyectos', W - 30, 46, { align: 'right' }); }
        doc.autoTable({ startY: 72, head: [['#', 'Comité', 'Tema', 'Estado', 'Responsable', 'Último avance']], body: rows.map((r, i) => [i + 1, r.comite.replace('Comité ', ''), r.tema, r.estado, r.responsable, r.ultimo ? `${r.fecha}: ${r.ultimo}` : '']),
          styles: { fontSize: 8.5, cellPadding: 5, valign: 'top' }, headStyles: { fillColor: [26, 56, 103], textColor: 255 }, alternateRowStyles: { fillColor: [244, 247, 252] },
          columnStyles: { 0: { cellWidth: 22 }, 1: { cellWidth: 90 }, 2: { cellWidth: 210 }, 3: { cellWidth: 70 }, 4: { cellWidth: 80 } },
          didParseCell: h => { if (h.section === 'body' && h.column.index === 3) { const k = Object.values(CST).find(s => s.label === h.cell.raw); if (k) h.cell.styles.textColor = k.color; h.cell.styles.fontStyle = 'bold'; } } });
        return saveFile(name + '.pdf', doc.output('blob'));
      }
    } catch (e) { toast('No se pudo exportar: ' + (e?.message || e)); }
  }

  // ---------------------------------------------------------------- Vista Proyectos (ficha por proyecto)
  ui.proyecto = null;
  function catState(list) {
    const today = todayStr(), open = list.filter(t => (isComite(t) ? t.estado !== 'resuelto' : t.status !== 'done'));
    if (open.some(t => t.due && t.due < today)) return { k: 'red', label: 'Vencido', color: '#B3261E' };
    if (open.some(t => t.estado === 'sinrespuesta')) return { k: 'red', label: 'Sin respuesta', color: '#B3261E' };
    if (open.length) return { k: 'yellow', label: `${open.length} pendiente${open.length === 1 ? '' : 's'}`, color: '#C99A2E' };
    return { k: 'green', label: 'Al día', color: '#2E7D4F' };
  }
  views.proyectos = () => {
    if (ui.proyecto) return projectDetail(ui.proyecto);
    const cards = projects.map(p => {
      const items = tasks.filter(t => t.project === p);
      const open = items.filter(t => isComite(t) ? t.estado !== 'resuelto' : t.status !== 'done');
      return { p, items, open };
    }).sort((a, b) => b.open.length - a.open.length || a.p.localeCompare(b.p, 'es'));
    return `<h1>Proyectos</h1><p class="sub">Ficha de cada proyecto con sus actividades importantes. 🟢 al día · 🟡 pendiente · 🔴 vencido o sin respuesta.</p>
      <div class="toolbar tareas-bar"><input id="pQ" placeholder="Buscar proyecto…" value="${esc(ui.pq || '')}"></div>
      <div class="proj-grid">${cards.filter(c => !ui.pq || norm(c.p).includes(norm(ui.pq))).map(c => `<button class="proj-card" data-proj="${esc(c.p)}">
        <div class="pc-head"><b>${esc(c.p)}</b><span class="pc-n">${c.open.length}</span></div>
        <div class="pc-cats">${CAT_KEYS.filter(k => k !== 'otros').map(k => { const st = catState(c.items.filter(t => (t.category || guessCat(t.title)) === k)); return `<span class="pc-cat" title="${esc(CATS[k].label)}: ${esc(st.label)}"><span class="dot" style="background:${st.color}"></span>${CATS[k].ico}</span>`; }).join('')}</div>
        <small>✓ ${c.open.filter(t => !isComite(t)).length} tareas · 🏗️ ${c.open.filter(t => isComite(t) && cmtDest(t) === 'constructora').length} constructora · 🤝 ${c.open.filter(t => isComite(t) && cmtDest(t) === 'alianza').length} Alianza</small>
      </button>`).join('')}</div>`;
  };
  function projectDetail(p) {
    const items = tasks.filter(t => t.project === p);
    const mine = items.filter(t => !isComite(t) && t.status !== 'done').sort((x, y) => (x.due || '9').localeCompare(y.due || '9'));
    const cmt = d => items.filter(t => isComite(t) && cmtDest(t) === d && t.estado !== 'resuelto');
    const cmtRow = t => { const s2 = CST[t.estado] || CST.pendiente, la = lastAvance(t); return `<div class="pd-row" data-cmt="${esc(t.id)}"><div><span class="sema-pill sm" style="background:${s2.bg};color:${s2.color}">${s2.label}</span><b>${esc(t.title)}</b></div>${la ? `<small class="sub">${esc(fmtDate(ymd(new Date(la.t).toISOString())))}: ${esc(la.text.slice(0, 110))}</small>` : ''}</div>`; };
    const col = (key, title, ico, list, rows) => `<section class="pd-col">
        <header><b>${ico} ${title}</b><span class="pc-n">${list.length}</span></header>
        <form class="pd-add" data-add="${key}"><input name="t" placeholder="${key === 'tarea' ? 'Nueva tarea de seguimiento…' : 'Nuevo tema…'}" aria-label="${title}">${key === 'tarea' ? '<input type="date" name="due" min="2020-01-01" max="2099-12-31" aria-label="Fecha">' : ''}<button class="btn btn-gold btn-sm">+</button></form>
        ${list.length ? rows : '<p class="sub" style="margin:6px 0">Nada pendiente.</p>'}
      </section>`;
    const cats = CAT_KEYS.filter(k => k !== 'otros').map(k => { const st = catState(items.filter(t => (t.category || guessCat(t.title)) === k)); return `<span class="cat-st" title="${esc(st.label)}"><span class="dot" style="background:${st.color}"></span>${CATS[k].ico} ${esc(CATS[k].label)} <small>${esc(st.label)}</small></span>`; }).join('');
    return `<div class="toolbar"><button class="btn btn-ghost btn-sm" id="pdBack">← Proyectos</button></div>
      <h1>${esc(p)}</h1>
      <div class="cat-strip">${cats}</div>
      <div class="pd-cols">
        ${col('tarea', 'Mis tareas de seguimiento', '✓', mine, mine.map(taskRow).join(''))}
        ${col('constructora', 'Comité con constructora', '🏗️', cmt('constructora'), cmt('constructora').map(cmtRow).join(''))}
        ${col('alianza', 'Comité Alianza', '🤝', cmt('alianza'), cmt('alianza').map(cmtRow).join(''))}
      </div>
      <div class="toolbar" style="margin-top:12px"><button class="btn btn-ghost btn-sm" id="pdMail">✉️ Ver correos del proyecto</button></div>
      <div id="pdMailRes"></div>`;
  }
  views.proyectos.after = root => {
    const q = $('#pQ', root); if (q) q.oninput = e => { ui.pq = e.target.value; renderView(); const n = $('#pQ'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); };
    root.querySelectorAll('[data-proj]').forEach(b => b.onclick = () => { ui.proyecto = b.dataset.proj; renderView(); window.scrollTo(0, 0); });
    const back = $('#pdBack', root); if (back) back.onclick = () => { ui.proyecto = null; renderView(); };
    bindTaskEvents(root);
    root.querySelectorAll('[data-cmt]').forEach(el => el.onclick = () => openComite(el.dataset.cmt));
    root.querySelectorAll('[data-add]').forEach(f => f.onsubmit = e => {
      e.preventDefault(); const title = f.t.value.trim(); if (!title) return f.t.focus();
      const kind = f.dataset.add;
      if (kind === 'tarea') {
        const w = parseWhen(title), due = (f.due && f.due.value) || w.due;
        if (due && !validDay(due)) return toast('La fecha no es válida. Revisa el año.');
        tasks.push({ id: uid(), created: Date.now(), status: 'todo', title, project: ui.proyecto, category: guessCat(title), priority: 'media', due, time: w.time, remind: due ? '0' : '', notes: '' });
        saveTasks();
      } else newComite({ title, project: ui.proyecto, comite: kind });
      renderView(); setTimeout(() => { const n = document.querySelector(`[data-add="${kind}"] input[name=t]`); if (n) n.focus(); }, 0);
    });
    const pm = $('#pdMail', root); if (pm) pm.onclick = async () => {
      const res = $('#pdMailRes', root); res.innerHTML = '<p class="sub">Buscando correos…</p>';
      try {
        if (!HOST.mcp) throw new Error(HOST_FRAME ? 'Gmail se está conectando; intenta en un momento.' : 'Los correos se ven en la versión publicada en claude.ai.');
        const lab = gmail.labels.length ? gmail.labels : (await (async () => { const r = await HOST.mcp.callTool(GMAIL, 'list_labels', {}); return ((r.payload && r.payload.labels) || []).map(l => ({ id: l.labelId, full: l.name, name: l.name.replace(/^[^/]+@[^/]+\//, '') })); })());
        const key = norm(ui.proyecto.split(' (')[0]);
        const l = lab.find(x => norm(x.name) === key) || lab.find(x => norm(x.name).includes(key));
        const query = l ? `label:${l.full.replace(/[\s/]/g, '-')} newer_than:60d` : `"${ui.proyecto.split(' (')[0]}" newer_than:30d`;
        const r = await HOST.mcp.callTool(GMAIL, 'search_threads', { query, pageSize: 15, view: 'THREAD_VIEW_SUMMARY' });
        const rows = threadRows((r.payload && r.payload.threads) || []);
        res.innerHTML = `<div class="found">${rows.length ? rows.map(x => `<div class="found-row"><b>${esc(x.subject)}</b><small>${esc(x.from)} · ${esc(x.date)}</small><p class="sub" style="margin:4px 0">${esc(x.snippet)}</p><div class="toolbar">${x.url ? `<a class="btn btn-ghost btn-sm" target="_blank" rel="noopener" href="${esc(x.url)}">Abrir en Gmail</a>` : ''}<button class="btn btn-ghost btn-sm" data-mk="${esc(x.id)}">+ Tema de comité</button></div></div>`).join('') : '<p class="sub">Sin correos recientes de este proyecto.</p>'}</div>`;
        res.querySelectorAll('[data-mk]').forEach(b => b.onclick = () => {
          const x = rows.find(y => y.id === b.dataset.mk);
          tasks.push({ id: uid(), kind: 'comite', created: Date.now(), title: x.subject.replace(/^(re|rv|fw|fwd)\s*:\s*/gi, ''), project: ui.proyecto, responsable: '', category: guessCat(x.subject + ' ' + x.snippet), estado: 'pendiente', status: 'todo', mail: { id: x.id, url: x.url, subject: x.subject }, history: [{ t: Date.now(), type: 'creado', text: 'Tema creado desde un correo' }, { t: Date.now(), type: 'avance', text: `Correo de ${x.from} (${x.date}): ${x.snippet}`, mail: { subject: x.subject, url: x.url } }] });
          saveTasks(); b.textContent = '✓ En comité'; b.disabled = true;
        });
      } catch (e) { res.innerHTML = `<p class="sub">${esc(e?.code ? mcpMsg(e) : e.message)}</p>`; }
    };
  };

  // ---------------------------------------------------------------- Vista Correo (Sofía)
  views.bandeja = () => `<h1>Correo</h1><p class="sub">Sofía lee tu Gmail en solo lectura: te resume los no leídos y te ayuda a encontrar un correo.</p>
    <div class="card bandeja-card">${WORK.bandeja.html()}</div>`;
  views.bandeja.after = root => { WORK.bandeja.bind(root); autoInbox(); };

  // ================================================================ v8: diseño con barra lateral, oficina en vivo y tablero de tareas
  const isOfficeView = () => ui.view === 'agencia' || ui.view === 'inicio';
  const userName = () => settings.delegate || 'Roberto Rocha';
  const firstName = () => userName().split(' ')[0];
  const initials = n => String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '?';
  const avatarColor = n => ['#1A3867', '#95762F', '#2B5297', '#5B3E8C', '#2E7D4F', '#3E6DB5', '#B3261E'][[...String(n)].reduce((a, c) => a + c.charCodeAt(0), 0) % 7];
  const isMine = t => !t.responsable || norm(t.responsable) === 'yo' || norm(t.responsable) === norm(userName()) || norm(t.responsable) === norm(firstName());

  // Fila unificada: tareas generales y temas de comité
  const EST = {
    pendiente: { label: 'Pendiente', color: '#8A6410', bg: '#FBEFCB' },
    proceso: { label: 'En proceso', color: '#1F4C94', bg: '#DCE7F8' },
    sinrespuesta: { label: 'Sin respuesta', color: '#9C2A22', bg: '#FBE2DF' },
    vencida: { label: 'Vencida', color: '#9C2A22', bg: '#FBE2DF' },
    completada: { label: 'Completada', color: '#1E6B42', bg: '#D9F0E3' }
  };
  function rowOf(t) {
    const today = todayStr(), cmt = isComite(t);
    let estado;
    if (cmt) estado = t.estado === 'resuelto' ? 'completada' : t.estado === 'sinrespuesta' ? 'sinrespuesta' : t.estado === 'curso' ? 'proceso' : 'pendiente';
    else estado = t.status === 'done' ? 'completada' : (validDay(t.due) && t.due < today) ? 'vencida' : (t.status === 'doing' || t.status === 'review') ? 'proceso' : 'pendiente';
    const tipo = cmt ? cmtDest(t) : 'tarea';
    const ag = !cmt && t.agent && AGENTS[t.agent] ? t.agent : '';
    const asignado = t.responsable && !isMine(t) ? t.responsable : ag ? AGENTS[ag].name : 'Yo';
    return { t, id: t.id, tipo, title: t.title, project: t.project || 'General / AGI', asignado, agent: ag, due: validDay(t.due) ? t.due : '', estado };
  }
  const TIPO = { tarea: { ico: '✓', label: 'Tarea', color: '#2B5297' }, constructora: { ico: '🏗️', label: 'Comité constructora', color: '#95762F' }, alianza: { ico: '🤝', label: 'Comité Alianza', color: '#5B3E8C' } };
  function allRows(f = {}) {
    const q = norm(f.q || '');
    return tasks.map(rowOf).filter(r =>
      (!f.scope || f.scope === 'todas' || (f.scope === 'mias' ? r.project === 'General / AGI' : r.asignado !== 'Yo')) &&
      (!f.asig || r.asignado === f.asig) && (!f.fecha || fechaOk(r, f.fecha)) &&
      (!f.project || r.project === f.project) && (!f.tipo || r.tipo === f.tipo) &&
      (!f.estado ? true : f.estado === 'abiertas' ? r.estado !== 'completada' : r.estado === f.estado) &&
      (!q || norm(r.title + ' ' + r.project + ' ' + r.asignado).includes(q)));
  }
  const rank = { vencida: 0, sinrespuesta: 1, pendiente: 2, proceso: 3, completada: 4 };
  const sortRows = (rows, f = {}) => rows.sort(
    f.sort === 'az' ? (a, b) => a.title.localeCompare(b.title, 'es') :
    f.sort === 'proj' ? (a, b) => a.project.localeCompare(b.project, 'es') || rank[a.estado] - rank[b.estado] :
    f.sort === 'asig' ? (a, b) => a.asignado.localeCompare(b.asignado, 'es') || rank[a.estado] - rank[b.estado] :
    f.sort === 'due' ? (a, b) => (a.due || '9').localeCompare(b.due || '9') :
    f.sort === 'due-desc' ? (a, b) => (b.due || '').localeCompare(a.due || '') :
    (a, b) => rank[a.estado] - rank[b.estado] || (a.due || '9').localeCompare(b.due || '9'));
  // Filtro por fecha límite
  const FECHAS = { vencidas: 'Vencidas', hoy: 'Hoy', semana: 'Próximos 7 días', mes: 'Este mes', sinfecha: 'Sin fecha' };
  function fechaOk(r, k) {
    const today = todayStr(), d = r.due;
    if (k === 'sinfecha') return !d;
    if (!d) return false;
    if (k === 'vencidas') return d < today && r.estado !== 'completada';
    if (k === 'hoy') return d === today;
    if (k === 'semana') { const e = new Date(today + 'T12:00:00'); e.setDate(e.getDate() + 7); return d >= today && d <= ymd(e.toISOString()); }
    if (k === 'mes') return d.slice(0, 7) === today.slice(0, 7);
    return true;
  }
  // Encabezados de la tabla como filtros: cada uno abre sus opciones.
  function thOptions(key, f) {
    const opt = (field, v, label) => ({ field, v, label, on: (f[field] || '') === v });
    if (key === 'desc') return [opt('sort', '', 'Orden normal (urgentes primero)'), opt('sort', 'az', 'Orden A → Z'), '—', opt('tipo', '', 'Todos los tipos'), ...Object.entries(TIPO).map(([k, v]) => opt('tipo', k, `${v.ico} ${v.label}`))];
    if (key === 'project') return [opt('project', '', 'Todos los proyectos'), ...projects.map(p => opt('project', p, p)), '—', opt('sort', 'proj', 'Ordenar por proyecto')];
    if (key === 'asig') { const names = [...new Set(allRows({ ...f, asig: '' }).map(r => r.asignado))].sort((a, b) => a === 'Yo' ? -1 : b === 'Yo' ? 1 : a.localeCompare(b, 'es'));
      return [opt('asig', '', 'Todos'), ...names.map(n => opt('asig', n, n)), '—', opt('sort', 'asig', 'Ordenar por asignado')]; }
    if (key === 'fecha') return [opt('fecha', '', 'Todas las fechas'), ...Object.entries(FECHAS).map(([k, v]) => opt('fecha', k, v)), '—', opt('sort', 'due', 'Más próximas primero'), opt('sort', 'due-desc', 'Más lejanas primero')];
    if (key === 'estado') return [opt('estado', '', 'Todos los estados'), opt('estado', 'abiertas', 'Abiertas'), ...Object.entries(EST).map(([k, v]) => opt('estado', k, v.label))];
    return [];
  }
  function thActive(key, f) {
    if (key === 'desc') return f.tipo ? TIPO[f.tipo]?.label : f.sort === 'az' ? 'A → Z' : '';
    if (key === 'project') return f.project || '';
    if (key === 'asig') return f.asig || '';
    if (key === 'fecha') return f.fecha ? FECHAS[f.fecha] : f.sort === 'due' ? 'Próximas primero' : f.sort === 'due-desc' ? 'Lejanas primero' : '';
    if (key === 'estado') return f.estado === 'abiertas' ? '' : f.estado ? EST[f.estado]?.label : 'Todos';
    return '';
  }
  function thMenu(anchor, key, f, rerender) {
    document.querySelector('.menu-pop')?.remove();
    const m = document.createElement('div'); m.className = 'menu-pop th-pop';
    const items = thOptions(key, f);
    m.innerHTML = items.map((o, i) => o === '—' ? '<hr>' : `<button data-i="${i}" class="${o.on ? 'on' : ''}"><span class="th-tick">${o.on ? '✓' : ''}</span>${esc(o.label)}</button>`).join('');
    document.body.appendChild(m);
    const r = anchor.getBoundingClientRect();
    m.style.top = Math.max(8, Math.min(innerHeight - m.offsetHeight - 8, r.bottom + 4)) + 'px'; m.style.left = Math.max(8, Math.min(innerWidth - m.offsetWidth - 8, r.left)) + 'px';
    const close = () => { m.remove(); document.removeEventListener('click', outside, true); };
    const outside = e => { if (!m.contains(e.target) && e.target !== anchor) close(); };
    setTimeout(() => document.addEventListener('click', outside, true), 0);
    m.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { const o = items[+b.dataset.i]; f[o.field] = o.v; close(); rerender(); });
  }

  function kpisHtml(rows) {
    const c = k => rows.filter(r => r.estado === k).length;
    const k = [
      { n: rows.length, l: 'Total', ico: '☰', bg: '#2F6FDB' },
      { n: c('pendiente') + c('vencida') + c('sinrespuesta'), l: 'Pendientes', ico: '◷', bg: '#E8A33D', sub: c('vencida') ? `${c('vencida')} vencidas` : '' },
      { n: c('proceso'), l: 'En proceso', ico: '✓', bg: '#2E9E62' },
      { n: c('completada'), l: 'Completadas', ico: '⚑', bg: '#8B4FCF' }
    ];
    return `<div class="kpis">${k.map(x => `<div class="kpi"><span class="kpi-ico" style="background:${x.bg}">${x.ico}</span><div><b>${x.n}</b><small>${x.l}${x.sub ? ` · <span class="red-t">${x.sub}</span>` : ''}</small></div></div>`).join('')}</div>`;
  }
  function filtersHtml(f) {
    return `<div class="pills">
      ${[['todas', 'Todas', ''], ['mias', 'Mis tareas', 'Solo las de General / AGI'], ['equipo', 'Equipo', 'Asignadas a otras personas o a los agentes']].map(([k, l, tt]) => `<button class="pill ${f.scope === k ? 'active' : ''}" data-scope="${k}" ${tt ? `title="${tt}"` : ''}>${l}</button>`).join('')}
      <select class="pill-sel" data-f="project" aria-label="Proyecto"><option value="">Proyectos</option>${projects.map(p => `<option ${p === f.project ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>
      <select class="pill-sel" data-f="tipo" aria-label="Tipo"><option value="">Tipo</option>${Object.entries(TIPO).map(([k, v]) => `<option value="${k}" ${k === f.tipo ? 'selected' : ''}>${v.ico} ${v.label}</option>`).join('')}</select>
      <select class="pill-sel" data-f="estado" aria-label="Estado"><option value="">Estados</option><option value="abiertas" ${f.estado === 'abiertas' ? 'selected' : ''}>Abiertas</option>${Object.entries(EST).map(([k, v]) => `<option value="${k}" ${k === f.estado ? 'selected' : ''}>${v.label}</option>`).join('')}</select>
    </div>`;
  }
  function tableHtml(rows, { limit = 0, group = false } = {}, f = {}) {
    const th = (key, label) => { const act = thActive(key, f); return `<th><button type="button" class="th-f ${act ? 'on' : ''}" data-th="${key}" aria-haspopup="menu">${label}<span class="th-car" aria-hidden="true">▾</span>${act ? `<small>${esc(act)}</small>` : ''}</button></th>`; };
    const head = `<thead><tr>${th('desc', 'Descripción')}${th('project', 'Proyecto')}${th('asig', 'Asignado a')}${th('fecha', 'Fecha límite')}${th('estado', 'Estado')}<th class="th-act">Acciones</th></tr></thead>`;
    const anyCol = f.asig || f.fecha || f.tipo || f.project || (f.estado && f.estado !== 'abiertas') || f.sort;
    if (!rows.length) return `<div class="tbl-wrap"><table class="tbl">${head}<tbody><tr class="empty-row"><td colspan="6"><div class="empty">No hay tareas con estos filtros.${anyCol ? ' <button type="button" class="link-btn" data-thclear>Quitar filtros de columnas</button>' : ''}</div></td></tr></tbody></table></div>`;
    const shown = limit ? rows.slice(0, limit) : rows;
    const row = r => `<tr data-row="${esc(r.id)}" tabindex="0">
        <td class="c-desc"><div class="cd"><button type="button" class="chk ${r.estado === 'completada' ? 'on' : ''}" data-chk="${esc(r.id)}" aria-pressed="${r.estado === 'completada'}" title="${r.estado === 'completada' ? 'Reabrir' : r.tipo === 'tarea' ? 'Marcar como hecha' : 'Marcar resuelto'}" aria-label="${r.estado === 'completada' ? 'Reabrir' : 'Marcar como hecha'}: ${esc(r.title)}">✓</button><span><b>${esc(r.title)}</b>${r.tipo !== 'tarea' ? `<small>${TIPO[r.tipo].ico} ${TIPO[r.tipo].label}</small>` : ''}</span></div></td>
        <td class="c-proj" data-label="Proyecto">${esc(r.project)}</td>
        <td class="c-asig" data-label="Asignado a"><span class="av" style="background:${r.agent ? AGENTS[r.agent].shirt : r.asignado === 'Yo' ? BRAND.azul : avatarColor(r.asignado)}">${esc(r.asignado === 'Yo' ? initials(userName()) : initials(r.asignado))}</span>${esc(r.asignado)}${r.agent ? ' <small class="ag-tag">IA</small>' : ''}</td>
        <td class="c-date" data-label="Fecha límite">${r.due ? `📅 ${esc(new Date(r.due + 'T12:00:00').toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' }))}` : '<span class="sub">—</span>'}</td>
        <td class="c-est" data-label="Estado"><span class="est" style="background:${EST[r.estado].bg};color:${EST[r.estado].color}">${EST[r.estado].label}</span></td>
        <td class="c-act"><button class="dots" data-menu="${esc(r.id)}" aria-label="Acciones">•••</button></td>
      </tr>`;
    let body;
    if (group) {
      const g = {}; shown.forEach(r => (g[r.project] = g[r.project] || []).push(r));
      body = Object.entries(g).sort((a, b) => b[1].length - a[1].length).map(([p, arr]) => `<tr class="grp"><td colspan="6"><b>${esc(p)}</b> <span class="sub">${arr.length} · ${arr.filter(r => r.estado !== 'completada').length} abiertas</span></td></tr>${arr.map(row).join('')}`).join('');
    } else body = shown.map(row).join('');
    return `<div class="tbl-wrap"><table class="tbl">${head}<tbody>${body}</tbody></table></div>${anyCol ? '<button type="button" class="link-btn th-clear" data-thclear>✕ Quitar filtros de columnas</button>' : ''}
      ${limit && rows.length > limit ? `<button class="btn btn-ghost btn-sm see-all" data-go="tareas">Ver las ${rows.length} →</button>` : ''}`;
  }
  function bindTable(root, f, rerender) {
    root.querySelectorAll('[data-scope]').forEach(b => b.onclick = () => { f.scope = b.dataset.scope; rerender(); });
    root.querySelectorAll('[data-f]').forEach(s => s.onchange = () => { f[s.dataset.f] = s.value; rerender(); });
    const open = id => { const t = tasks.find(x => x.id === id); if (!t) return; isComite(t) ? openComite(id) : openTask(id); };
    root.querySelectorAll('[data-row]').forEach(tr => { tr.onclick = e => { if (!e.target.closest('.dots, .chk')) open(tr.dataset.row); }; tr.onkeydown = e => { if (e.key === 'Enter' && !e.target.closest('.chk, .dots')) open(tr.dataset.row); }; });
    root.querySelectorAll('[data-chk]').forEach(b => b.onclick = e => {
      e.stopPropagation(); const t = tasks.find(x => x.id === b.dataset.chk); if (!t) return;
      const snap = { status: t.status, estado: t.estado, doneAt: t.doneAt, hl: (t.history || []).length };
      const nowDone = toggleDone(t); saveTasks();
      b.classList.toggle('on', nowDone); b.closest('tr')?.classList.toggle('just-done', nowDone);
      const undo = () => { const x = tasks.find(y => y.id === t.id); if (!x) return; x.status = snap.status; if (snap.estado !== undefined) x.estado = snap.estado; x.doneAt = snap.doneAt; if (x.history) x.history.length = snap.hl; saveTasks(); rerender(); };
      toast(nowDone ? `✓ Hecha: ${t.title.slice(0, 50)}` : `Reabierta: ${t.title.slice(0, 50)}`, { label: 'Deshacer', fn: undo });
      setTimeout(rerender, nowDone ? 650 : 0);
    });
    root.querySelectorAll('[data-menu]').forEach(b => b.onclick = e => { e.stopPropagation(); rowMenu(b, b.dataset.menu, rerender); });
    root.querySelectorAll('[data-go]').forEach(b => b.onclick = () => setView(b.dataset.go));
    root.querySelectorAll('[data-th]').forEach(b => b.onclick = e => { e.stopPropagation(); thMenu(b, b.dataset.th, f, rerender); });
    root.querySelectorAll('[data-thclear]').forEach(b => b.onclick = () => { Object.assign(f, { asig: '', fecha: '', tipo: '', project: '', sort: '', estado: 'abiertas' }); rerender(); });
  }
  // Marca como hecha (o resuelto, si es de comité) o la reabre. Devuelve true si quedó hecha.
  function toggleDone(t) {
    if (isComite(t)) {
      const done = t.estado === 'resuelto'; t.estado = done ? 'curso' : 'resuelto'; t.status = done ? 'todo' : 'done';
      (t.history = t.history || []).push({ t: Date.now(), type: 'estado', text: `Estado: ${CST[t.estado].label}` });
      if (!done) t.doneAt = Date.now(); return !done;
    }
    const done = t.status === 'done'; t.status = done ? 'todo' : 'done'; if (!done) t.doneAt = Date.now(); return !done;
  }
  function rowMenu(anchor, id, rerender) {
    document.querySelector('.menu-pop')?.remove();
    const t = tasks.find(x => x.id === id); if (!t) return;
    const cmt = isComite(t), done = cmt ? t.estado === 'resuelto' : t.status === 'done';
    const m = document.createElement('div'); m.className = 'menu-pop';
    const cal = !cmt && validDay(t.due) ? googleCalendarUrl(t) : null;
    m.innerHTML = `<button data-a="open">Abrir</button>
      <button data-a="toggle">${done ? 'Reabrir' : (cmt ? 'Marcar resuelto' : 'Marcar completada')}</button>
      ${!cmt && !done && t.agent !== 'bandeja' ? `<button data-a="work">✦ Trabajar con ${t.agent && AGENTS[t.agent] ? esc(AGENTS[t.agent].name) : 'el equipo'}</button>` : ''}
      ${!cmt && !done ? '<button data-a="doing">Marcar en proceso</button>' : ''}
      ${cal ? `<a href="${esc(cal)}" target="_blank" rel="noopener">Agregar a Google Calendar</a>` : ''}
      <button data-a="del" class="danger">Eliminar</button>`;
    document.body.appendChild(m);
    const r = anchor.getBoundingClientRect();
    m.style.top = Math.min(innerHeight - m.offsetHeight - 8, r.bottom + 4) + 'px'; m.style.left = Math.max(8, r.right - m.offsetWidth) + 'px';
    const close = () => { m.remove(); document.removeEventListener('click', outside, true); };
    const outside = e => { if (!m.contains(e.target)) close(); };
    setTimeout(() => document.addEventListener('click', outside, true), 0);
    m.querySelectorAll('[data-a]').forEach(b => b.onclick = () => {
      const a = b.dataset.a;
      if (a === 'open') { close(); return cmt ? openComite(id) : openTask(id); }
      if (a === 'work') { close(); return workOnTask(id); }
      if (a === 'del') return confirmClick(b, '¿Seguro? Toca otra vez', () => { tasks = tasks.filter(x => x.id !== id); saveTasks(); close(); rerender(); });
      if (a === 'toggle') toggleDone(t);
      if (a === 'doing') t.status = 'doing';
      saveTasks(); close(); rerender();
    });
  }

  // ---------------------------------------------------------------- Oficina de agentes en vivo
  const HERO_AGENTS = ['coordinacion', 'bandeja', 'peticiones', 'textos', 'piezas'];
  function agentLive(k) {
    const r = agentLiveBase(k), n = tasks.filter(t => !isComite(t) && t.status !== 'done' && t.agent === k).length;
    if (n && r.st !== 'Trabajando') r.text = `${n} tarea${n === 1 ? '' : 's'} asignada${n === 1 ? '' : 's'} · ${r.text}`;
    return r;
  }
  function agentLiveBase(k) {
    const a = AGENTS[k], act = office.activity[k];
    if (office.status[k] && act) return { st: 'Trabajando', cls: 'work', text: `${act.verb.charAt(0) + act.verb.slice(1).toLowerCase()} ${act.text}` };
    const pa = pendingActs(k);
    if (pa.length && !(k === 'peticiones' && office.work.peticiones.step === 2)) return { st: 'Te pregunta', cls: 'alert', text: pa[0].status === 'plan' ? `Tiene su plan listo: espera tu «Proceder»${pa.length > 1 ? ` · ${pa.length - 1} más` : ''}` : `Tiene preguntas antes de empezar${pa.length > 1 ? ` · ${pa.length} actividades` : ''}` };
    const today = todayStr(), open = tasks.filter(t => !isComite(t) && t.status !== 'done'), ib = office.inbox;
    if (k === 'coordinacion') {
      const v = open.filter(t => validDay(t.due) && t.due < today).length, h = open.filter(t => t.due === today).length, c = comiteItems().filter(t => t.estado !== 'resuelto').length;
      return { st: 'En línea', cls: v ? 'alert' : 'ok', text: `Vigila ${open.length} tareas · ${v} vencidas · ${h} para hoy · ${c} temas de comité` };
    }
    if (k === 'bandeja') return ib ? { st: 'En línea', cls: 'ok', text: `Leyó tu bandeja ${ago(ib.at)}: ${ib.total} sin leer${(ib.derechos || []).length ? ` · ${ib.derechos.length} derechos de petición` : ''}` } : { st: 'En línea', cls: 'idle', text: 'Lista para resumir tu correo' };
    if (k === 'peticiones') {
      if (office.work.peticiones.step === 2) return { st: 'Te pregunta', cls: 'alert', text: 'Tiene preguntas antes de redactar un borrador' };
      const ds = ((ib && ib.derechos) || []).filter(d => d.vence).sort((x, y) => x.vence.localeCompare(y.vence));
      return ds.length ? { st: 'En línea', cls: businessDaysLeft(ds[0].vence) <= 3 ? 'alert' : 'ok', text: `Vigila ${ds.length} peticiones · la próxima vence ${fmtDate(ds[0].vence)}` } : { st: 'En línea', cls: 'idle', text: 'Sin derechos de petición por vencer' };
    }
    if (k === 'textos') return { st: 'En línea', cls: 'idle', text: 'Listo para revisar redacción y ortografía' };
    if (k === 'piezas') return { st: 'En línea', cls: 'idle', text: `Listo para piezas informativas · ${logos.length} logos guardados` };
    return { st: 'En línea', cls: 'idle', text: a.role };
  }
  // ---------------------------------------------------------------- Avatares (v10): personajes 3D estilo película animada
  // Volumen con degradados (luz suave desde arriba a la izquierda), ojos grandes y expresivos y vestuario corporativo.
  const LOOK = {
    coordinacion: { skin: '#EDBE9A', hair: '#4A2E1F', style: 'long', eye: '#6B4226', lips: '#C0605F', fem: true, neck: 'v', inner: '#FFFFFF', extra: ['earrings', 'necklace'], mug: '#C9A54C' },
    bandeja: { skin: '#F3D2B3', hair: '#1E1915', style: 'pony', eye: '#4A3324', lips: '#CE7270', fem: true, neck: 'v', inner: '#DCE8F7', extra: ['headset'], mug: '#FFFFFF' },
    peticiones: { skin: '#C98F66', hair: '#2E1C12', style: 'wavy', eye: '#4A2C17', lips: '#A9524E', fem: true, neck: 'v', inner: '#F4EEDF', extra: ['earrings'], mug: '#B9A6D9' },
    textos: { skin: '#EDC3A0', hair: '#3A2A1F', style: 'short', eye: '#3F6A86', lips: '#B5705F', fem: false, neck: 'tie', inner: '#FFFFFF', tie: '#1A3867', extra: ['glasses', 'beard'], mug: '#1A3867' },
    piezas: { skin: '#8D5A3B', hair: '#1C1612', style: 'curly', eye: '#3A2416', lips: '#7E4434', fem: false, neck: 'turtle', inner: '#1A3867', extra: ['headphones'], mug: '#E8B9A0' }
  };
  const shade = (hex, f) => '#' + [1, 3, 5].map(i => Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * f))).toString(16).padStart(2, '0')).join('');
  const tint = (hex, t) => '#' + [1, 3, 5].map(i => { const v = parseInt(hex.slice(i, i + 2), 16); return Math.round(v + (255 - v) * t).toString(16).padStart(2, '0'); }).join('');
  let avSeq = 0;
  // Degradados propios de cada personaje (prefijo único por dibujo para no chocar entre SVG).
  function avDefs(k, p) {
    const L = LOOK[k] || LOOK.coordinacion, sk = L.skin, hr = L.hair, cl = (AGENTS[k] || AGENTS.coordinacion).shirt;
    return `<defs>
      <radialGradient id="${p}sk" cx=".38" cy=".32" r=".78"><stop offset="0" stop-color="${tint(sk, .16)}"/><stop offset=".55" stop-color="${sk}"/><stop offset="1" stop-color="${shade(sk, .76)}"/></radialGradient>
      <linearGradient id="${p}hr" x1="0" y1="0" x2=".35" y2="1"><stop offset="0" stop-color="${tint(hr, .3)}"/><stop offset=".45" stop-color="${hr}"/><stop offset="1" stop-color="${shade(hr, .6)}"/></linearGradient>
      <radialGradient id="${p}ir" cx=".42" cy=".38" r=".62"><stop offset="0" stop-color="${tint(L.eye, .45)}"/><stop offset=".7" stop-color="${L.eye}"/><stop offset="1" stop-color="${shade(L.eye, .45)}"/></radialGradient>
      <radialGradient id="${p}bl"><stop offset="0" stop-color="#F08377" stop-opacity=".42"/><stop offset="1" stop-color="#F08377" stop-opacity="0"/></radialGradient>
      <linearGradient id="${p}cl" x1="0" y1="0" x2="1" y2=".25"><stop offset="0" stop-color="${tint(cl, .22)}"/><stop offset=".45" stop-color="${cl}"/><stop offset="1" stop-color="${shade(cl, .62)}"/></linearGradient>
      <linearGradient id="${p}in" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${tint(L.inner, .1)}"/><stop offset="1" stop-color="${shade(L.inner, .82)}"/></linearGradient>
      <radialGradient id="${p}ao"><stop offset="0" stop-color="#0B1A33" stop-opacity=".32"/><stop offset="1" stop-color="#0B1A33" stop-opacity="0"/></radialGradient>
      <linearGradient id="${p}au" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F3DE9E"/><stop offset=".5" stop-color="#C9A54C"/><stop offset="1" stop-color="#8A6A25"/></linearGradient>
      <linearGradient id="${p}ch" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#3A4E78"/><stop offset=".5" stop-color="#24324F"/><stop offset="1" stop-color="#151F36"/></linearGradient>
      <linearGradient id="${p}dk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F7F1E7"/><stop offset="1" stop-color="#DCCDB4"/></linearGradient>
      <linearGradient id="${p}mn" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#34446A"/><stop offset="1" stop-color="#121A2E"/></linearGradient>
      <linearGradient id="${p}sc" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4B7FCB"/><stop offset="1" stop-color="#22457F"/></linearGradient>
      <linearGradient id="${p}mg" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${tint(L.mug, .35)}"/><stop offset=".5" stop-color="${L.mug}"/><stop offset="1" stop-color="${shade(L.mug, .7)}"/></linearGradient>
    </defs>`;
  }
  // Cabeza completa centrada en (cx, 166).
  function headSvg(k, cx, p) {
    const L = LOOK[k] || LOOK.coordinacion, sk = L.skin, y = 166, has = x => L.extra.includes(x), H = `url(#${p}hr)`, S = `url(#${p}sk)`;
    const shine = (d, w = 2.2) => `<path d="${d}" stroke="${tint(L.hair, .55)}" stroke-width="${w}" fill="none" stroke-linecap="round" opacity=".55"/>`;
    let back = '', front = '';
    if (L.style === 'long') {
      back = `<path d="M${cx - 26} 158 C ${cx - 32} 124, ${cx + 32} 124, ${cx + 26} 158 C ${cx + 30} 178, ${cx + 26} 192, ${cx + 29} 204 C ${cx + 24} 208, ${cx + 19} 206, ${cx + 17} 200 L ${cx - 17} 200 C ${cx - 19} 206, ${cx - 24} 208, ${cx - 29} 204 C ${cx - 26} 192, ${cx - 30} 178, ${cx - 26} 158 Z" fill="${H}"/>`;
      front = `<path d="M${cx - 24} 168 C ${cx - 28} 132, ${cx + 4} 124, ${cx + 22} 142 C ${cx + 26} 148, ${cx + 25} 156, ${cx + 24} 164 C ${cx + 18} 150, ${cx + 6} 146, ${cx - 4} 147 C ${cx - 14} 150, ${cx - 20} 158, ${cx - 24} 168 Z" fill="${H}"/>`
        + shine(`M${cx - 12} 137 C ${cx - 2} 133, ${cx + 10} 135, ${cx + 17} 142`) + shine(`M${cx - 20} 152 C ${cx - 22} 160, ${cx - 22} 166, ${cx - 21} 172`, 1.4);
    } else if (L.style === 'pony') {
      back = `<g class="av-pony"><path d="M${cx + 18} 146 C ${cx + 38} 146, ${cx + 38} 176, ${cx + 28} 190 C ${cx + 26} 176, ${cx + 24} 162, ${cx + 18} 152 Z" fill="${H}"/></g>`;
      front = `<path d="M${cx - 24} 164 C ${cx - 26} 130, ${cx + 26} 128, ${cx + 24} 162 C ${cx + 18} 148, ${cx + 2} 143, ${cx - 10} 148 C ${cx - 17} 151, ${cx - 21} 157, ${cx - 24} 164 Z" fill="${H}"/>`
        + `<ellipse cx="${cx + 20}" cy="147" rx="3.2" ry="4.2" fill="url(#${p}au)"/>` + shine(`M${cx - 13} 138 C ${cx - 3} 134, ${cx + 9} 135, ${cx + 15} 140`);
    } else if (L.style === 'wavy') {
      back = `<path d="M${cx - 28} 156 C ${cx - 36} 122, ${cx + 36} 122, ${cx + 28} 156 C ${cx + 37} 170, ${cx + 26} 184, ${cx + 33} 197 C ${cx + 28} 206, ${cx + 21} 207, ${cx + 17} 201 L ${cx - 17} 201 C ${cx - 21} 207, ${cx - 28} 206, ${cx - 33} 197 C ${cx - 26} 184, ${cx - 37} 170, ${cx - 28} 156 Z" fill="${H}"/>`;
      front = `<path d="M${cx - 25} 170 C ${cx - 31} 132, ${cx + 26} 124, ${cx + 26} 160 C ${cx + 22} 150, ${cx + 14} 145, ${cx + 4} 144 C ${cx - 2} 150, ${cx - 12} 152, ${cx - 16} 158 C ${cx - 20} 161, ${cx - 23} 165, ${cx - 25} 170 Z" fill="${H}"/>`
        + shine(`M${cx - 14} 136 C ${cx - 4} 131, ${cx + 8} 132, ${cx + 16} 139`) + shine(`M${cx + 27} 168 c 4 6, -3 10, 2 17`, 1.4) + shine(`M${cx - 28} 170 c -4 6, 3 10, -2 17`, 1.4);
    } else if (L.style === 'short') {
      front = `<path d="M${cx - 23} 164 C ${cx - 27} 134, ${cx - 8} 127, ${cx + 6} 130 C ${cx + 20} 131, ${cx + 27} 142, ${cx + 23} 164 L ${cx + 21} 152 C ${cx + 14} 146, ${cx + 2} 145, ${cx - 8} 147 C ${cx - 14} 148, ${cx - 19} 151, ${cx - 21} 156 Z" fill="${H}"/>`
        + `<path d="M${cx - 23} 158 l1 12 l2 -1 l0 -10 Z M${cx + 23} 158 l-1 12 l-2 -1 l0 -10 Z" fill="${H}"/>` + shine(`M${cx - 10} 134 C ${cx} 130, ${cx + 10} 132, ${cx + 16} 138`) ;
    } else if (L.style === 'curly') {
      const pts = [[-20, 150], [-15, 140], [-6, 135], [5, 134], [14, 138], [20, 147], [-11, 145], [0, 141], [10, 143], [-19, 158], [20, 157]];
      front = pts.map(([dx, cy], j) => `<circle cx="${cx + dx}" cy="${cy}" r="${j > 8 ? 5 : 7.5}" fill="${H}"/>`).join('')
        + pts.slice(0, 9).map(([dx, cy]) => `<circle cx="${cx + dx - 2}" cy="${cy - 2.5}" r="1.8" fill="${tint(L.hair, .45)}" opacity=".45"/>`).join('');
    }
    const ears = [-1, 1].map(sd => `<ellipse cx="${cx + sd * 22.5}" cy="${y + 3}" rx="4.6" ry="6.2" fill="${S}"/><ellipse cx="${cx + sd * 22.5}" cy="${y + 3}" rx="2.2" ry="3.6" fill="${shade(sk, .78)}" opacity=".55"/>`).join('');
    const face = `<path d="M${cx - 23} ${y - 3} C ${cx - 23} ${y - 31}, ${cx + 23} ${y - 31}, ${cx + 23} ${y - 3} C ${cx + 23} ${y + 14}, ${cx + 12} ${y + 27}, ${cx} ${y + 27.5} C ${cx - 12} ${y + 27}, ${cx - 23} ${y + 14}, ${cx - 23} ${y - 3} Z" fill="${S}"/>`
      + `<ellipse cx="${cx - 7}" cy="${y - 14}" rx="9" ry="5" fill="#fff" opacity=".16"/>`
      + `<ellipse cx="${cx - 12.5}" cy="${y + 11}" rx="6.5" ry="4.2" fill="url(#${p}bl)"/><ellipse cx="${cx + 12.5}" cy="${y + 11}" rx="6.5" ry="4.2" fill="url(#${p}bl)"/>`;
    const bc = shade(L.hair, .95), bw = L.fem ? 2.3 : 3.1;
    const brows = `<g class="av-brows"><path d="M${cx - 14.5} ${y - 9} Q ${cx - 9} ${y - 13.5} ${cx - 3.5} ${y - 10.5}" stroke="${bc}" stroke-width="${bw}" fill="none" stroke-linecap="round"/><path d="M${cx + 3.5} ${y - 10.5} Q ${cx + 9} ${y - 13.5} ${cx + 14.5} ${y - 9}" stroke="${bc}" stroke-width="${bw}" fill="none" stroke-linecap="round"/></g>`;
    const eye = sd => { const ex = cx + sd * 8.6, ey = y + 1;
      return `<ellipse cx="${ex}" cy="${ey}" rx="5.5" ry="6.2" fill="#FBFBFD"/><path d="M${ex - 5.4} ${ey - .5} Q ${ex} ${ey - 6.6} ${ex + 5.4} ${ey - .5} Q ${ex} ${ey - 4.6} ${ex - 5.4} ${ey - .5} Z" fill="${shade(sk, .8)}" opacity=".35"/>`
        + `<circle cx="${ex + .5}" cy="${ey + .7}" r="4" fill="url(#${p}ir)"/><circle cx="${ex + .5}" cy="${ey + .7}" r="1.95" fill="#120D0A"/>`
        + `<circle cx="${ex + 2}" cy="${ey - 1.2}" r="1.5" fill="#fff"/><circle cx="${ex - 1.2}" cy="${ey + 2.4}" r=".7" fill="#fff" opacity=".85"/>`
        + `<path d="M${ex - 5.9} ${ey - .6} Q ${ex} ${ey - 7.6} ${ex + 5.9} ${ey - .6}" stroke="#2A1A12" stroke-width="${L.fem ? 1.9 : 1.4}" fill="none" stroke-linecap="round"/>`
        + (L.fem ? `<path d="M${ex + sd * 5.6} ${ey - 1.4} l${sd * 2.2} -1.8" stroke="#2A1A12" stroke-width="1.3" stroke-linecap="round"/>` : '')
        + `<path d="M${ex - 4.4} ${ey - 8} Q ${ex} ${ey - 10.4} ${ex + 4.4} ${ey - 8}" stroke="${shade(sk, .72)}" stroke-width="1" fill="none" opacity=".45"/>`; };
    const eyes = `<g class="av-look"><g class="av-eyes">${eye(-1)}${eye(1)}</g></g>`;
    const nose = `<ellipse cx="${cx + .6}" cy="${y + 5}" rx="1.3" ry="3.4" fill="#fff" opacity=".22"/><path d="M${cx - 1} ${y + 5} Q ${cx + 3.8} ${y + 11} ${cx - .4} ${y + 12.6}" stroke="${shade(sk, .7)}" stroke-width="1.6" fill="none" stroke-linecap="round" opacity=".8"/><ellipse cx="${cx}" cy="${y + 12.2}" rx="3.4" ry="1.4" fill="${shade(sk, .72)}" opacity=".35"/>`;
    let acc = '';
    if (has('beard')) acc += `<path d="M${cx - 22.5} ${y + 1} C ${cx - 22} ${y + 21}, ${cx - 12} ${y + 29}, ${cx} ${y + 29.5} C ${cx + 12} ${y + 29}, ${cx + 22} ${y + 21}, ${cx + 22.5} ${y + 1} C ${cx + 19} ${y + 13}, ${cx + 12} ${y + 15.5}, ${cx} ${y + 15} C ${cx - 12} ${y + 15.5}, ${cx - 19} ${y + 13}, ${cx - 22.5} ${y + 1} Z" fill="${H}" opacity=".93"/><path d="M${cx - 8} ${y + 16.2} Q ${cx} ${y + 12.4} ${cx + 8} ${y + 16.2} Q ${cx} ${y + 15} ${cx - 8} ${y + 16.2} Z" fill="${H}"/>`;
    const mouth = `<g class="av-mouth"><path d="M${cx - 7} ${y + 17.4} Q ${cx} ${y + 24.4} ${cx + 7} ${y + 17.4} Q ${cx} ${y + 19.8} ${cx - 7} ${y + 17.4} Z" fill="#6E2A27"/><path d="M${cx - 5.2} ${y + 18.4} Q ${cx} ${y + 20} ${cx + 5.2} ${y + 18.4} L ${cx + 4.4} ${y + 19.6} Q ${cx} ${y + 20.9} ${cx - 4.4} ${y + 19.6} Z" fill="#fff"/><path d="M${cx - 4} ${y + 22.6} Q ${cx} ${y + 24} ${cx + 4} ${y + 22.6}" stroke="${L.lips}" stroke-width="1.5" fill="none" stroke-linecap="round" opacity=".7"/></g>`;
    if (has('glasses')) acc += `<g fill="#fff" fill-opacity=".14" stroke="#1E2230" stroke-width="1.7"><rect x="${cx - 15.6}" y="${y - 5.4}" width="13.6" height="12" rx="4.6"/><rect x="${cx + 2}" y="${y - 5.4}" width="13.6" height="12" rx="4.6"/></g><path d="M${cx - 2} ${y - 1} q2 -1.4 4 0 M${cx - 15.6} ${y - 2} l-7 -2 M${cx + 15.6} ${y - 2} l7 -2" stroke="#1E2230" stroke-width="1.6" fill="none"/><path d="M${cx - 12} ${y - 3} l4 -1.2 M${cx + 5.6} ${y - 3} l4 -1.2" stroke="#fff" stroke-width="1.2" opacity=".7" stroke-linecap="round"/>`;
    if (has('earrings')) acc += [-1, 1].map(sd => `<circle cx="${cx + sd * 22.6}" cy="${y + 11}" r="2.4" fill="url(#${p}au)"/><circle cx="${cx + sd * 22.6 - .7}" cy="${y + 10.3}" r=".7" fill="#fff" opacity=".8"/>`).join('');
    if (has('headset')) acc += `<path d="M${cx - 25.5} ${y} C ${cx - 28} ${y - 38}, ${cx + 28} ${y - 38}, ${cx + 25.5} ${y}" stroke="#1C2742" stroke-width="3" fill="none"/><rect x="${cx - 31}" y="${y - 7}" width="10" height="15" rx="5" fill="url(#${p}mn)"/><path d="M${cx - 26} ${y + 6} q1 13 15 13" stroke="#1C2742" stroke-width="1.8" fill="none"/><circle cx="${cx - 10}" cy="${y + 19}" r="2.5" fill="#1C2742"/><circle cx="${cx - 10.6}" cy="${y + 18.3}" r=".8" fill="#9FC3F2"/>`;
    if (has('headphones')) acc += `<path d="M${cx - 26} ${y - 2} C ${cx - 31} ${y - 44}, ${cx + 31} ${y - 44}, ${cx + 26} ${y - 2}" stroke="url(#${p}au)" stroke-width="5" fill="none"/>` + [-1, 1].map(sd => `<rect x="${cx + sd * 26.5 - 6}" y="${y - 10}" width="12" height="18" rx="6" fill="url(#${p}mn)"/><rect x="${cx + sd * 26.5 - 3.5}" y="${y - 7}" width="3" height="10" rx="1.5" fill="#fff" opacity=".18"/>`).join('');
    return `${back}${ears}${face}${front}${brows}${eyes}${nose}${acc}${mouth}`;
  }
  // Escritorio con la persona sentada, teclado, monitor y taza.
  function deskSvg(k, cx, i) {
    const a = AGENTS[k], L = LOOK[k] || LOOK.coordinacion, working = !!office.status[k], d = `style="animation-delay:-${(i * 1.7).toFixed(1)}s"`;
    const p = `av${++avSeq}-`, sk = L.skin, cl = `url(#${p}cl)`, sleeve = shade(a.shirt, .88);
    let scr = '';
    for (let j = 0; j < 5; j++) scr += `<rect class="scr-l" style="animation-delay:${(j * .22).toFixed(2)}s" x="${cx + 50}" y="${206 + j * 8}" width="${[40, 30, 46, 24, 36][(j + i) % 5]}" height="3" rx="1.5" fill="${j === 0 ? '#E9D9AE' : '#BCD6F7'}"/>`;
    let neck = '';
    if (L.neck === 'tie') neck = `<path d="M${cx - 13} 205 L ${cx} 230 L ${cx + 13} 205 Z" fill="url(#${p}in)"/><path d="M${cx - 3.4} 208 L ${cx + 3.4} 208 L ${cx + 2.4} 212 L ${cx + 4.6} 232 L ${cx} 238 L ${cx - 4.6} 232 L ${cx - 2.4} 212 Z" fill="${L.tie}"/><path d="M${cx - 1} 213 l-1.6 18" stroke="#fff" stroke-width="1" opacity=".22"/>`;
    else if (L.neck === 'turtle') neck = `<path d="M${cx - 14} 204 L ${cx} 232 L ${cx + 14} 204 Z" fill="url(#${p}in)"/><rect x="${cx - 9.5}" y="198" width="19" height="10" rx="4.5" fill="url(#${p}in)"/>`;
    else neck = `<path d="M${cx - 13} 205 L ${cx} 228 L ${cx + 13} 205 Z" fill="url(#${p}in)"/>` + (L.extra.includes('necklace') ? `<path d="M${cx - 7} 207 Q ${cx} 217 ${cx + 7} 207" stroke="url(#${p}au)" stroke-width="1.2" fill="none"/><circle cx="${cx}" cy="215.5" r="2" fill="url(#${p}au)"/>` : '');
    return `<g class="desk-g ${working ? 'working' : ''}">${avDefs(k, p)}
      <ellipse cx="${cx}" cy="358" rx="128" ry="9" fill="url(#${p}ao)"/>
      <path d="M${cx - 40} 268 L ${cx - 44} 186 C ${cx - 44} 170, ${cx - 30} 162, ${cx} 162 C ${cx + 30} 162, ${cx + 44} 170, ${cx + 44} 186 L ${cx + 40} 268 Z" fill="url(#${p}ch)"/><path d="M${cx - 34} 176 C ${cx - 20} 168, ${cx + 20} 168, ${cx + 34} 176" stroke="#fff" stroke-width="2" opacity=".12" fill="none"/>
      <g class="av-body" ${d}>
        <rect x="${cx - 7.5}" y="186" width="15" height="24" rx="6" fill="${shade(sk, .9)}"/><ellipse cx="${cx}" cy="192" rx="10" ry="4.5" fill="${shade(sk, .62)}" opacity=".45"/>
        <path d="M${cx - 44} 270 C ${cx - 45} 230, ${cx - 38} 212, ${cx - 15} 204 L ${cx + 15} 204 C ${cx + 38} 212, ${cx + 45} 230, ${cx + 44} 270 Z" fill="${cl}"/>
        ${neck}
        <path d="M${cx - 15} 204 L ${cx - 3} 234 L ${cx - 10} 238 L ${cx - 17} 216 Z M${cx + 15} 204 L ${cx + 3} 234 L ${cx + 10} 238 L ${cx + 17} 216 Z" fill="${tint(a.shirt, .12)}"/>
        <path d="M${cx - 15} 204 L ${cx - 3} 234 M${cx + 15} 204 L ${cx + 3} 234" stroke="${shade(a.shirt, .6)}" stroke-width="1" opacity=".6"/>
        <path d="M${cx - 38} 222 C ${cx - 30} 214, ${cx - 22} 210, ${cx - 16} 208" stroke="#fff" stroke-width="2.2" opacity=".14" fill="none" stroke-linecap="round"/>
        <circle cx="${cx}" cy="248" r="2" fill="${shade(a.shirt, .55)}"/><circle cx="${cx}" cy="260" r="2" fill="${shade(a.shirt, .55)}"/>
        <path d="M${cx + 20} 226 l7 0 l-1 4 l-5 0 Z" fill="url(#${p}au)"/>
        <g class="av-head" ${d}>${headSvg(k, cx, p)}</g>
      </g>
      <path d="M${cx - 35} 222 C ${cx - 47} 240, ${cx - 36} 256, ${cx - 20} 260" stroke="${sleeve}" stroke-width="14" fill="none" stroke-linecap="round"/><path d="M${cx - 40} 230 C ${cx - 44} 240, ${cx - 38} 250, ${cx - 30} 255" stroke="#fff" stroke-width="2" opacity=".14" fill="none" stroke-linecap="round"/>
      <path d="M${cx + 35} 222 C ${cx + 47} 240, ${cx + 36} 256, ${cx + 20} 260" stroke="${shade(a.shirt, .74)}" stroke-width="14" fill="none" stroke-linecap="round"/>
      <rect x="${cx - 122}" y="265" width="244" height="13" rx="5" fill="url(#${p}dk)"/><rect x="${cx - 122}" y="265" width="244" height="3" rx="1.5" fill="#fff" opacity=".7"/>
      <rect x="${cx - 112}" y="278" width="224" height="76" fill="#EFE5D4"/><rect x="${cx - 112}" y="278" width="224" height="10" fill="#000" opacity=".07"/><rect x="${cx - 112}" y="340" width="224" height="14" fill="#000" opacity=".05"/>
      <ellipse cx="${cx}" cy="266" rx="40" ry="3.4" fill="#0B1A33" opacity=".12"/>
      <rect x="${cx - 32}" y="258" width="64" height="8" rx="2.5" fill="#E1E7F0"/><rect x="${cx - 32}" y="264" width="64" height="2" rx="1" fill="#AEB9CC"/><rect x="${cx - 28}" y="260" width="56" height="2" rx="1" fill="#C3CEDF"/>
      <g class="av-hand-l"><ellipse cx="${cx - 17}" cy="259.5" rx="7.2" ry="5.6" fill="url(#${p}sk)"/><path d="M${cx - 21} 262 l0 2 M${cx - 17.5} 262.6 l0 2 M${cx - 14} 262 l0 2" stroke="${shade(sk, .72)}" stroke-width="1" stroke-linecap="round"/></g>
      <g class="av-hand-r"><ellipse cx="${cx + 17}" cy="259.5" rx="7.2" ry="5.6" fill="url(#${p}sk)"/><path d="M${cx + 21} 262 l0 2 M${cx + 17.5} 262.6 l0 2 M${cx + 14} 262 l0 2" stroke="${shade(sk, .72)}" stroke-width="1" stroke-linecap="round"/></g>
      <rect x="${cx + 40}" y="194" width="74" height="56" rx="6" fill="url(#${p}mn)"/><rect x="${cx + 44}" y="198" width="66" height="47" rx="2.5" fill="${working ? `url(#${p}sc)` : '#283858'}" class="${working ? 'glow' : ''}"/>${scr}
      <path d="M${cx + 44} 198 L ${cx + 70} 198 L ${cx + 52} 245 L ${cx + 44} 245 Z" fill="#fff" opacity=".07"/>
      <rect x="${cx + 73}" y="250" width="8" height="12" fill="#1C2742"/><path d="M${cx + 60} 266 L ${cx + 94} 266 L ${cx + 90} 261 L ${cx + 64} 261 Z" fill="url(#${p}mn)"/>
      <rect x="${cx - 101}" y="247" width="18" height="19" rx="3.5" fill="url(#${p}mg)"/><ellipse cx="${cx - 92}" cy="247.5" rx="9" ry="2.2" fill="#5A3A22"/><path d="M${cx - 83} 251 q8 0 8 6.5 q0 6.5 -8 6.5" stroke="${shade(L.mug, .8)}" stroke-width="2.6" fill="none"/>
      <g class="steam"><path d="M${cx - 96} 242 q-3 -5 0 -9 q3 -4 0 -8" stroke="#C9D3E2" stroke-width="2" fill="none" stroke-linecap="round"/><path d="M${cx - 89} 242 q-3 -5 0 -9 q3 -4 0 -8" stroke="#C9D3E2" stroke-width="2" fill="none" stroke-linecap="round"/></g>
    </g>`;
  }
  // Cara para los círculos de avatar (panel del agente, resultados).
  const faceSvg = k => { const p = `av${++avSeq}-`; return `<svg viewBox="-34 128 68 68" class="face-svg" aria-hidden="true">${avDefs(k, p)}${headSvg(k, 0, p)}</svg>`; };

  // ---------------------------------------------------------------- Dictado central: dilo y Valeria lo asigna
  const voice = { text: '', partial: '', state: 'idle', last: null, local: null };
  const DEST_TXT = { tarea: 'Tarea para ti', constructora: 'Comité con constructora', alianza: 'Comité Alianza', piezas: 'Mateo · pieza informativa', textos: 'Tomás · texto', peticiones: 'Daniela · derecho de petición', correo: 'Sofía · buscar correo' };
  function guessDest(text) {
    const n = norm(text);
    if (/derecho de peticion|derechos de peticion|tutela|\bpqr\b/.test(n)) return 'peticiones';
    if (/pieza|flyer|afiche|banner|grafic|post para|comunicado visual/.test(n)) return 'piezas';
    if (/(corrig|revis|redact|mejora).{0,25}(texto|carta|circular|comunicado|correo)/.test(n)) return 'textos';
    if (/busca(r)? (el |un )?correo|encuentra (el |un )?correo|que correo/.test(n)) return 'correo';
    if (/comite alianza/.test(n)) return 'alianza';
    if (/\bcomite\b/.test(n)) return 'constructora';
    return 'tarea';
  }
  function voiceHtml() {
    const listening = voice.state !== 'idle';
    const r = voice.last;
    return `<section class="voice-bar" id="voiceBar" aria-label="Asignar una tarea hablando">
      <form id="voiceForm" class="vb-main">
        <button type="button" class="vb-mic ${listening ? 'on' : ''}" id="voiceMic" aria-label="${listening ? 'Terminar y enviar' : 'Hablar'}" title="${listening ? 'Toca para terminar y enviar' : 'Toca y dicta la tarea'}"><span class="vb-ring"></span>${listening ? '■' : '🎙️'}</button>
        <div class="vb-txt"><b>${listening ? 'Te escucho… toca ■ para enviar' : 'Dime qué necesitas'}</b>
          <input name="t" value="${esc(voice.text)}" placeholder="Dicta o escribe: «Llamar a la constructora de Singular el viernes a las 10»" aria-label="Encargo para el equipo" autocomplete="off">
          <small id="voicePartial">${esc(voice.partial) || 'Valeria lo registra como tarea, tema de comité o se lo pasa al agente que corresponde.'}</small></div>
        <button class="btn btn-gold vb-send" ${office.status.coordinacion ? 'disabled' : ''}>${office.status.coordinacion ? 'Asignando…' : 'Enviar'}</button>
      </form>
      ${r ? `<div class="vb-res ${r.ok ? '' : 'err'}"><span class="p-avatar sm face" style="background:${r.agent ? AGENTS[r.agent].shirt : BRAND.azul}">${r.agent ? faceSvg(r.agent) : '✓'}</span>
        <span class="vb-res-t"><b>${esc(r.head)}</b><small>${esc(r.sub || '')}</small></span>
        ${r.taskId ? `<button type="button" class="btn btn-ghost btn-sm" data-vopen="${esc(r.taskId)}">Abrir</button><button type="button" class="btn btn-ghost btn-sm" data-vundo="${esc(r.taskId)}">Deshacer</button>` : ''}</div>` : ''}
    </section>`;
  }
  function renderVoice() { const el = $('#voiceBar'); if (!el) return; const a = document.activeElement, typing = a && el.contains(a) && a.tagName === 'INPUT'; if (typing) { paintVoice(); return; } el.outerHTML = voiceHtml(); bindVoice(); }
  function paintVoice() {
    const el = $('#voiceBar'); if (!el) return;
    const listening = voice.state !== 'idle', mic = $('#voiceMic', el);
    mic.classList.toggle('on', listening); mic.lastChild.textContent = listening ? '■' : '🎙️';
    $('.vb-txt b', el).textContent = listening ? 'Te escucho… toca ■ para enviar' : 'Dime qué necesitas';
    const p = $('#voicePartial', el); p.textContent = voice.partial || (listening ? '…' : 'Valeria lo registra como tarea, tema de comité o se lo pasa al agente que corresponde.');
    const inp = el.querySelector('input[name=t]'); if (inp && inp.value !== voice.text) inp.value = voice.text;
  }
  function appendVoice(t) { voice.text = (voice.text ? voice.text + t : t.replace(/^\s+/, '')); voice.partial = ''; paintVoice(); }
  let voiceHooked = false;
  function hookDictation() {
    const d = HOST.dictation; if (!d || voiceHooked) return; voiceHooked = true;
    d.onPartial(({ text }) => { voice.partial = text; paintVoice(); });
    d.onFinal(({ text }) => appendVoice(text));
    d.onState(({ state, reason }) => {
      voice.state = state; paintVoice();
      if (state !== 'idle') return;
      voice.partial = ''; paintVoice();
      if ((reason === 'stopped' || reason === 'viewer_stopped') && voice.text.trim()) dispatchVoice();
      else if (reason === 'unavailable') toast('El dictado no está disponible aquí: escribe la tarea o usa el micrófono de tu teclado.');
      else if (reason === 'rate_limited') toast('El dictado está ocupado: intenta en un momento.');
      else if (reason === 'upstream_error') toast('No se pudo usar el micrófono. Intenta de nuevo.');
    });
  }
  function micPressed() {
    const d = HOST.dictation;
    if (d) {
      if (d.active()) { d.stop().catch(() => {}); return; }
      d.start().catch(e => {
        if (e?.code === 'not_granted') toast('El micrófono no tiene permiso. Puedes activarlo en el menú Permisos del artefacto o escribir la tarea.');
        else if (e?.code === 'unavailable') toast('El dictado no está disponible en esta vista (usa Chrome o Edge en el computador). Puedes escribir la tarea.');
        else if (e?.code !== 'stopped' && e?.code !== 'dismissed') toast('No se pudo iniciar el dictado: ' + (e?.message || e?.code || ''));
      });
      return;
    }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!HOST_FRAME && SR) {
      if (voice.local) { voice.local.stop(); return; }
      const rec = new SR(); rec.lang = 'es-CO'; rec.continuous = true; rec.interimResults = true; voice.local = rec;
      rec.onresult = ev => { let interim = ''; for (let i = ev.resultIndex; i < ev.results.length; i++) { const r = ev.results[i]; if (r.isFinal) appendVoice((voice.text ? ' ' : '') + r[0].transcript.trim()); else interim += r[0].transcript; } voice.partial = interim; paintVoice(); };
      rec.onerror = ev => { if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') toast('El navegador no permite el micrófono. Escribe la tarea.'); };
      rec.onend = () => { voice.local = null; voice.state = 'idle'; voice.partial = ''; paintVoice(); if (voice.text.trim()) dispatchVoice(); };
      voice.state = 'listening'; paintVoice(); try { rec.start(); } catch { voice.local = null; voice.state = 'idle'; paintVoice(); }
      return;
    }
    toast(HOST_FRAME ? 'Cargando el dictado… si no aparece, usa el micrófono de tu teclado (Win + H en Windows, Fn dos veces en Mac).' : 'Usa el micrófono de tu teclado (Win + H en Windows, Fn dos veces en Mac) y luego Enviar.');
    $('#voiceBar input')?.focus();
  }
  function bindVoice() {
    const el = $('#voiceBar'); if (!el) return;
    const f = $('#voiceForm', el);
    $('#voiceMic', el).onclick = micPressed;
    f.t.oninput = () => { voice.text = f.t.value; };
    f.onsubmit = e => { e.preventDefault(); voice.text = f.t.value; if (!voice.text.trim()) return f.t.focus(); dispatchVoice(); };
    el.querySelectorAll('[data-vopen]').forEach(b => b.onclick = () => { const t = tasks.find(x => x.id === b.dataset.vopen); if (!t) return toast('Ya no existe.'); isComite(t) ? openComite(t.id) : openTask(t.id); });
    el.querySelectorAll('[data-vundo]').forEach(b => b.onclick = () => { tasks = tasks.filter(x => x.id !== b.dataset.vundo); saveTasks(); voice.last = { ok: true, head: 'Deshecho', sub: 'El registro se eliminó.' }; renderVoice(); renderHomeTasks(true); refreshOffice(); });
  }
  async function dispatchVoice() {
    const text = voice.text.trim(); if (!text) return;
    if (office.status.coordinacion) return toast('Valeria está asignando otro encargo. Espera un momento.');
    voice.text = ''; voice.partial = ''; renderVoice();
    let j = {};
    if (hasClaude()) {
      const raw = await work('coordinacion', { verb: 'ASIGNA', text: text.slice(0, 50), title: 'Asignar encargo dictado', saveAs: null, focus: false, fn: () => askClaude(projCtx('coordinacion').trimStart() + (projCtx('coordinacion') ? '\n\n' : '') + `Eres Valeria, coordinadora del equipo de la Coordinación de Proyectos de Alianza Grupo Inmobiliario (administración de propiedad horizontal en Colombia). ${firstName()} te dictó un encargo (puede tener errores de transcripción). Decide a dónde va:
"tarea": algo que ${firstName()} mismo debe hacer o recordar (llamar, reunirse, revisar, enviar, visitar…).
"constructora": un tema para llevar al comité con la constructora de un proyecto.
"alianza": un tema para el Comité Alianza (interno).
"piezas": Mateo diseña una pieza informativa (flyer para WhatsApp).
"textos": Tomás corrige o mejora la redacción de un texto.
"peticiones": Daniela responde o revisa un derecho de petición, tutela o PQR.
"correo": Sofía busca un correo en Gmail.
Proyectos válidos: ${projects.join(', ')}. Hoy es ${todayStr()}.
Responde SOLO JSON: {"destino":"tarea|constructora|alianza|piezas|textos|peticiones|correo","titulo":"frase corta en infinitivo, sin la fecha","proyecto":"uno de la lista o General / AGI","prioridad":"alta|media|baja","motivo":"una frase para explicar la asignación"}`, text) });
      try { j = parseJson(raw || '{}'); } catch { j = {}; }
    }
    const dest = DEST_TXT[j.destino] ? j.destino : guessDest(text);
    const project = projects.includes(j.proyecto) ? j.proyecto : matchProject(text);
    const title = (j.titulo || text.split('\n')[0]).slice(0, 160);
    const prio = ['alta', 'media', 'baja'].includes(j.prioridad) ? j.prioridad : (/urgente|hoy mismo|ya mismo/.test(norm(text)) ? 'alta' : 'media');
    let res;
    if (dest === 'tarea') {
      const w = parseWhen(text), due = validDay(w.due) ? w.due : '';
      const t = { id: uid(), created: Date.now(), status: 'todo', title, notes: title !== text ? 'Dictado: ' + text : '', project, category: guessCat(text), priority: prio, due, time: due ? w.time : '', remind: due ? (w.time ? '30' : '0') : '' };
      tasks.push(t); saveTasks();
      logEvent('coordinacion', `Registré tu tarea «${title.slice(0, 60)}»`, true, 'vos');
      res = { ok: true, agent: 'coordinacion', head: `✓ Tarea registrada · ${project}`, sub: `${title}${due ? ' · ' + fmtDate(due) + (t.time ? ' ' + t.time : '') + ' · con aviso' + (FESTIVOS.has(due) ? ' · ⚠️ ese día es festivo' : '') : ' · sin fecha'}`, taskId: t.id };
    } else if (dest === 'constructora' || dest === 'alianza') {
      const comite = dest === 'constructora' && project !== 'General / AGI' ? 'constructora' : 'alianza';
      const t = newComite({ title, project, comite });
      logEvent('coordinacion', `Agregué al ${comiteOf(t)}: «${title.slice(0, 60)}»`, true, 'vos');
      res = { ok: true, agent: 'coordinacion', head: `✓ ${comiteOf(t)}`, sub: title + (dest === 'constructora' && comite === 'alianza' ? ' · no identifiqué el proyecto: quedó en Comité Alianza' : ''), taskId: t.id };
    } else if (dest === 'correo') {
      res = { ok: true, agent: 'bandeja', head: 'Sofía está buscando el correo', sub: text };
      voice.last = res; renderVoice();
      office.work.bandeja.query = text; openAgent('bandeja', true); findEmail(text);
      return;
    } else {
      const t = { id: uid(), created: Date.now(), status: 'doing', title, notes: 'Dictado: ' + text, project, category: guessCat(text), priority: prio, due: '', time: '', remind: '', agent: dest };
      tasks.push(t); saveTasks();
      res = { ok: true, agent: dest, head: `→ ${AGENTS[dest].name} te hará unas preguntas`, sub: j.motivo || title, taskId: t.id };
      voice.last = res; renderVoice(); renderHomeTasks(true);
      office.work.coordinacion = { text, project, taskId: t.id, to: dest, from: 'voz' };
      await routeToTeam();
      return;
    }
    voice.last = res; renderVoice(); renderHomeTasks(true); refreshOffice();
    toast(res.head);
  }

  function heroSvg() {
    const W = 1400, H = 380, T = -90;
    let s = `<svg viewBox="0 ${T} ${W} ${H - T}" class="hero-svg" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#BFD8F2"/><stop offset="1" stop-color="#EAF3FC"/></linearGradient>
      <linearGradient id="floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E9E1D3"/><stop offset="1" stop-color="#D8CCB8"/></linearGradient></defs>
      <rect y="${T}" width="${W}" height="${H - T}" fill="#F3F6FA"/>`;
    // ventanales con ciudad
    for (let i = 0; i < 6; i++) {
      const x = 40 + i * 225, w = 190;
      if (i === 2 || i === 3) continue;
      s += `<rect x="${x}" y="-60" width="${w}" height="274" rx="4" fill="url(#sky)"/>`;
      for (let b = 0; b < 7; b++) { const bw = 16 + (b * 7 + i * 5) % 18, bh = 40 + (b * 31 + i * 17) % 90; s += `<rect x="${x + 6 + b * 26}" y="${214 - bh}" width="${bw}" height="${bh}" fill="${b % 2 ? '#9DBCE0' : '#B5CDE9'}"/>`; }
      s += `<rect x="${x}" y="-60" width="${w}" height="274" rx="4" fill="none" stroke="#DDE6F1" stroke-width="6"/><line x1="${x + w / 2}" y1="-60" x2="${x + w / 2}" y2="214" stroke="#DDE6F1" stroke-width="4"/>`;
    }
    // columnas azules
    [24, 248, 1128, 1352].forEach(x => s += `<rect x="${x}" y="${T}" width="26" height="${250 - T}" fill="#1A3867"/>`);
    // muro central con logo
    s += `<rect x="470" y="${T}" width="460" height="${250 - T}" fill="#FBFCFE"/><rect x="470" y="${T}" width="460" height="${250 - T}" fill="none" stroke="#E3E9F2"/>`;
    s += `<rect x="502" y="-74" width="396" height="136" rx="16" fill="#FFFFFF" stroke="#E3E9F2"/><image href="${ALZ_LOGO}" x="516" y="-62" width="368" height="98" preserveAspectRatio="xMidYMid meet"/>
      <text x="700" y="56" text-anchor="middle" font-family="Caveat,cursive" font-size="22" font-weight="700" fill="#95762F">Juntos logramos más</text>`;
    // piso
    s += `<rect x="0" y="250" width="${W}" height="${H - 250}" fill="url(#floor)"/><rect x="0" y="248" width="${W}" height="4" fill="#CBBFA8"/>`;
    // plantas
    [[150, 236], [600, 238], [840, 238], [1270, 236]].forEach(([x, y]) => s += `<rect x="${x - 12}" y="${y}" width="24" height="22" rx="3" fill="#FFFFFF" stroke="#D9DEE6"/><path d="M${x} ${y} C ${x - 30} ${y - 30}, ${x - 10} ${y - 60}, ${x} ${y - 70} C ${x + 10} ${y - 60}, ${x + 30} ${y - 30}, ${x} ${y}" fill="#3C8D5A"/><path d="M${x} ${y} C ${x - 22} ${y - 20}, ${x - 34} ${y - 40}, ${x - 26} ${y - 52} M${x} ${y} C ${x + 22} ${y - 20}, ${x + 34} ${y - 40}, ${x + 26} ${y - 52}" stroke="#4FA66D" stroke-width="8" fill="none" stroke-linecap="round"/>`);
    // escritorios y agentes
    HERO_AGENTS.forEach((k, i) => { s += deskSvg(k, 180 + i * 260, i); });
    return s + '</svg>';
  }
  function heroHtml() {
    const n = HERO_AGENTS.length, working = HERO_AGENTS.filter(k => office.status[k]).length;
    return `<section class="hero" id="hero"><div class="hero-in">
      ${heroSvg()}
      <div class="hero-title"><span class="hero-ico">👥</span><div><b>Nuestra Oficina de Agentes</b><small>Equipo trabajando por tus proyectos</small></div></div>
      <div class="hero-chip"><span class="dot pulse"></span>${n} agentes en línea${working ? ` · ${working} trabajando` : ''}</div>
      ${HERO_AGENTS.map((k, i) => { const a = AGENTS[k], L = agentLive(k); return `<button class="hero-agent ${L.cls}" data-agent="${k}" style="left:${(180 + i * 260) / 14}%">
          <span class="h-bubble">${office.status[k] ? '<i class="typing"><b></b><b></b><b></b></i>' : ''}${esc(L.text)}</span>
          <span class="h-plate"><b>${esc(a.name)}</b><small>${esc(a.role)}</small><em><span class="dot"></span>${esc(L.st)}</em></span>
        </button>`; }).join('')}
    </div></section>`;
  }
  function renderHero() { const h = $('#hero'); if (!h) return; h.outerHTML = heroHtml(); bindHero(); }
  function bindHero() { document.querySelectorAll('#hero [data-agent]').forEach(b => b.onclick = () => openAgent(b.dataset.agent, true)); }

  // ---------------------------------------------------------------- Consultas a Valeria
  office.consultas = store.get('consultas', []);
  function saveConsultas() { store.set('consultas', office.consultas); if (HOST.db) HOST.db.doc('meta/consultas').set({ items: JSON.parse(JSON.stringify(office.consultas.slice(0, 30))) }).catch(dbFail); }
  function consultasHtml() {
    return `<section class="card ask-card">
      <div class="ask-head"><span class="ask-ico">?</span><div><b>¿Tienes una duda?</b><small>Consulta o registra tu inquietud aquí. Responde Valeria con tus tareas y comités.</small></div></div>
      <form id="askForm"><textarea name="q" rows="2" placeholder="Ej.: ¿Qué tengo pendiente con la constructora en Singular?"></textarea>
        <div class="toolbar"><button class="btn btn-primary btn-sm ask-btn" ${office.status.coordinacion ? 'disabled' : ''}>💬 ${office.status.coordinacion ? 'Pensando…' : 'Crear consulta'}</button><button type="button" class="btn btn-ghost btn-sm" id="askTask">Guardar como tarea</button></div></form>
      <div class="ask-recent"><div class="ar-head"><b>Tus consultas recientes</b></div>
        ${office.consultas.length ? office.consultas.slice(0, 4).map((c, i) => `<button class="ar-item" data-cq="${i}"><span>💬</span><span><b>${esc(c.q.slice(0, 70))}</b><small>${esc(ago(c.t))}${c.a ? '' : ' · sin respuesta'}</small></span></button>`).join('') : '<p class="sub" style="margin:6px 0 0">Aún no has hecho consultas.</p>'}
      </div></section>`;
  }
  function bindConsultas(root) {
    const f = $('#askForm', root); if (!f) return;
    f.onsubmit = async e => {
      e.preventDefault(); const q = f.q.value.trim(); if (!q) return f.q.focus();
      if (!hasClaude()) return toast('Claude aún no está disponible.');
      const ctx = tasks.filter(t => (isComite(t) ? t.estado !== 'resuelto' : t.status !== 'done')).slice(0, 150).map(t => { const r = rowOf(t); return `- [${TIPO[r.tipo].label}] ${r.title} | ${r.project} | ${r.asignado} | ${r.due || 'sin fecha'} | ${EST[r.estado].label}${isComite(t) && lastAvance(t) ? ' | último avance: ' + lastAvance(t).text.slice(0, 120) : ''}`; }).join('\n');
      const ib = office.inbox ? `Bandeja (${ago(office.inbox.at)}): ${office.inbox.resumen}` : '';
      const ans = await work('coordinacion', { verb: 'RESPONDE', text: q.slice(0, 50), title: 'Consulta', saveAs: null, focus: false, fn: () => askClaude(projCtx('coordinacion').trimStart() + (projCtx('coordinacion') ? '\n\n' : '') + `Eres Valeria, coordinadora del equipo de la Coordinación de Proyectos de Alianza Grupo Inmobiliario (administración de propiedad horizontal en Colombia). Responde la consulta de ${firstName()} de forma breve, clara y práctica, en español de Colombia, usando SOLO la información de sus tareas, temas de comité y bandeja. Si la información no alcanza, dilo y sugiere qué registrar. Hoy es ${todayStr()}.`, `CONSULTA: ${q}\n\nTAREAS Y TEMAS ABIERTOS:\n${ctx || 'ninguno'}\n\n${ib}`) });
      office.consultas.unshift({ t: Date.now(), q, a: ans || '' }); office.consultas = office.consultas.slice(0, 30); saveConsultas();
      renderView(); if (ans) showConsulta(0);
    };
    $('#askTask', root).onclick = () => { const q = f.q.value.trim(); if (!q) return f.q.focus(); tasks.push({ id: uid(), created: Date.now(), status: 'todo', title: q.slice(0, 160), notes: q.length > 160 ? q : '', project: matchProject(q), category: guessCat(q), priority: 'media', due: '', time: '', remind: '' }); saveTasks(); office.consultas.unshift({ t: Date.now(), q, a: '(Guardada como tarea)' }); saveConsultas(); toast('Guardada como tarea.'); renderView(); };
    root.querySelectorAll('[data-cq]').forEach(b => b.onclick = () => showConsulta(Number(b.dataset.cq)));
  }
  function showConsulta(i) {
    const c = office.consultas[i]; if (!c) return; const d = $('#viewDialog');
    d.innerHTML = `<div class="vd"><header><div><b>${esc(c.q)}</b><small>${esc(new Date(c.t).toLocaleString('es-CO', { timeZone: TZ }))}</small></div><button class="p-close" id="cqClose">×</button></header><div class="output">${esc(c.a || 'Sin respuesta.')}</div></div>`;
    if (!d.open) d.showModal(); $('#cqClose', d).onclick = () => d.close();
  }

  // ---------------------------------------------------------------- Vista Inicio
  ui.home = { scope: 'todas', project: '', tipo: '', estado: 'abiertas', q: '', asig: '', fecha: '', sort: '' };
  // Franja de atajos: recordatorios, entregables por aprobar, comité y correo.
  function stripHtml() {
    const today = todayStr(), open = tasks.filter(t => !isComite(t) && t.status !== 'done');
    const late = open.filter(t => validDay(t.due) && t.due < today).length, hoy = open.filter(t => t.due === today).length;
    const next = open.filter(t => validDay(t.due) && t.due >= today && t.remind !== '' && t.remind != null).sort((a, b) => (a.due + (a.time || '')).localeCompare(b.due + (b.time || '')))[0];
    const cmt = comiteItems().filter(t => t.estado !== 'resuelto'), sinr = cmt.filter(t => t.estado === 'sinrespuesta').length;
    const ib = office.inbox, pend = office.pending.length;
    const card = (go, ico, big, small, tone = '') => `<button class="st-card ${tone}" data-go="${go}"><span class="st-ico" aria-hidden="true">${ico}</span><span><b>${big}</b><small>${small}</small></span></button>`;
    return card('recordatorios', '🔔', late ? `${late} vencida${late === 1 ? '' : 's'} · ${hoy} hoy` : `${hoy} para hoy`, next ? `Próximo aviso: ${esc(next.title.slice(0, 38))}` : 'Recordatorios y fechas', late ? 'red' : hoy ? 'gold' : '') +
      card('repo', '✓', `${pend} por aprobar`, 'Entregables del equipo', pend ? 'blue' : '') +
      card('comite', '🗂️', `${cmt.length} tema${cmt.length === 1 ? '' : 's'} de comité`, sinr ? `<span class="dot" style="background:#B3261E"></span> ${sinr} sin respuesta` : 'Semáforo al día', sinr ? 'red' : '') +
      card('bandeja', '✉️', ib ? `${ib.total || 0} sin leer` : 'Correo', ib ? `Resumen ${esc(ago(ib.at))}` : 'Sofía lo resume en solo lectura');
  }
  function homeTasksHtml() {
    const f = ui.home, rows = sortRows(allRows(f), f);
    return `<div class="tc-head"><span class="tc-ico">✓</span><div><h2>Tareas</h2><small>Gestiona y da seguimiento a todas tus tareas, las de tu equipo y las de comité</small></div>
            <label class="search"><span>🔍</span><input id="hQ" placeholder="Buscar tareas…" value="${esc(f.q)}"></label></div>
          ${kpisHtml(allRows({ ...f, estado: '' }))}
          ${filtersHtml(f)}
          ${tableHtml(rows, { limit: 8 }, f)}`;
  }
  // Redibuja solo el recuadro de tareas (sin tocar la oficina ni el panel del agente).
  function renderHomeTasks(force = false) {
    const el = $('#homeTasks'); if (!el) return;
    const a = document.activeElement; if (!force && a && el.contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) return;
    el.innerHTML = homeTasksHtml(); bindHomeTasks(el);
  }
  function bindHomeTasks(root) {
    bindTable(root, ui.home, () => renderHomeTasks(true));
    const q = $('#hQ', root); q.oninput = e => { ui.home.q = e.target.value; const el = $('#homeTasks'); el.innerHTML = homeTasksHtml(); bindHomeTasks(el); const n = $('#hQ'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); };
  }
  views.inicio = () => {
    return `${heroHtml()}
      ${voiceHtml()}
      <div class="h-strip" id="strip">${stripHtml()}</div>
      <div class="home-grid">
        <section class="card tasks-card" id="homeTasks">${homeTasksHtml()}</section>
        <div class="home-side">${consultasHtml()}</div>
      </div>
      <aside class="agent-panel" id="panel" hidden></aside>`;
  };
  views.inicio.after = root => {
    bindHero(); bindVoice();
    const stp = $('#strip', root); if (stp) stp.onclick = e => {
      const b = e.target.closest('[data-go]'); if (!b) return;
      const g = b.dataset.go;
      if (g === 'recordatorios') { ui.tt.estado = 'abiertas'; return setView('tareas'); }
      if (g === 'comite') { ui.comite.only = ''; }
      setView(g);
    };
    bindHomeTasks($('#homeTasks', root));
    bindConsultas(root); renderPanel(); autoInbox();
  };

  // ---------------------------------------------------------------- Vista Tareas (tablero completo)
  ui.tt = { scope: 'todas', project: '', tipo: '', estado: 'abiertas', q: '', group: false, asig: '', fecha: '', sort: '' };
  const tareasQuick = views.tareas;
  views.tareas = () => {
    const f = ui.tt, rows = sortRows(allRows(f), f);
    const full = tareasQuick();
    const quick = full.slice(full.indexOf('<form id="quickTask"'), full.indexOf('</form>', full.indexOf('<form id="quickTask"')) + 7);
    return `<div class="page-head"><span class="tc-ico">✓</span><div><h1>Tareas</h1><p class="sub">Todo en un solo lugar: tus tareas, las de tu equipo y los temas de comité, por proyecto.</p></div></div>
      <section class="card">${quick}</section>
      <section class="card tasks-card">
        <div class="tc-head"><div class="seg seg-sm"><button class="${!f.group ? 'active' : ''}" data-grp="0">Lista</button><button class="${f.group ? 'active' : ''}" data-grp="1">Por proyecto</button></div>
          <label class="search"><span>🔍</span><input id="tQ2" placeholder="Buscar tareas…" value="${esc(f.q)}"></label>
          <button class="btn btn-ghost btn-sm" id="btnIcsAll">📅 Exportar al calendario</button></div>
        ${kpisHtml(allRows({ ...f, estado: '' }))}
        ${filtersHtml(f)}
        ${tableHtml(rows, { group: f.group }, f)}
      </section>`;
  };
  const tareasQuickAfter = tareasQuick.after;
  views.tareas.after = root => {
    // Reutiliza la lógica del formulario rápido (tarea / comité constructora / comité Alianza)
    const fake = document.createElement('div'); fake.innerHTML = '<input id="tProject"><input id="tCat"><input id="tQ"><button id="btnIcsAll"></button>';
    const proxy = { querySelector: s => root.querySelector(s) || fake.querySelector(s), querySelectorAll: s => root.querySelectorAll(s) };
    tareasQuickAfter(Object.assign(Object.create(root), proxy));
    const f = ui.tt;
    bindTable(root, f, () => renderView());
    root.querySelectorAll('[data-grp]').forEach(b => b.onclick = () => { f.group = b.dataset.grp === '1'; renderView(); });
    const q = $('#tQ2', root); q.oninput = e => { f.q = e.target.value; renderView(); const n = $('#tQ2'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); };
    $('#btnIcsAll', root).onclick = () => { const list = tasks.filter(x => !isComite(x) && x.status !== 'done' && validDay(x.due)); if (!list.length) return toast('No hay tareas con fecha.'); downloadIcs(list, 'tareas-alianza.ics'); };
  };

  // ---------------------------------------------------------------- Vista Reportes
  views.reportes = () => {
    const today = todayStr();
    const data = projects.map(p => {
      const its = tasks.filter(t => (t.project || 'General / AGI') === p), rows = its.map(rowOf), open = rows.filter(r => r.estado !== 'completada');
      const avs = its.flatMap(t => (t.history || []).filter(h => h.type !== 'creado')).sort((a, b) => b.t - a.t);
      return { p, total: rows.length, open: open.length, venc: rows.filter(r => r.estado === 'vencida').length, sinr: rows.filter(r => r.estado === 'sinrespuesta').length, cons: open.filter(r => r.tipo === 'constructora').length, ali: open.filter(r => r.tipo === 'alianza').length, done7: its.filter(t => t.doneAt > Date.now() - 7 * 864e5).length, last: avs[0] };
    }).filter(d => d.total).sort((a, b) => b.venc + b.sinr - (a.venc + a.sinr) || b.open - a.open);
    const all = tasks.map(rowOf);
    return `<div class="page-head"><span class="tc-ico" style="background:#8B4FCF">▥</span><div><h1>Reportes</h1><p class="sub">Cómo va cada proyecto. Corte del ${esc(new Date().toLocaleDateString('es-CO', { dateStyle: 'long', timeZone: TZ }))}.</p></div></div>
      <section class="card">${kpisHtml(all)}
        <div class="toolbar"><button class="btn btn-gold btn-sm" id="rpXlsx">⬇️ Excel de todas las tareas</button><span class="sub" style="margin:0">Temas de comité:</span><button class="btn btn-ghost btn-sm" data-exp="xlsx">Excel</button><button class="btn btn-ghost btn-sm" data-exp="pdf">PDF</button><button class="btn btn-ghost btn-sm" data-exp="txt">Texto</button></div></section>
      <section class="card"><div class="tbl-wrap"><table class="tbl rep"><thead><tr><th>Proyecto</th><th>Abiertas</th><th>Vencidas</th><th>Sin respuesta</th><th>🏗️ Constructora</th><th>🤝 Alianza</th><th>Cerradas (7 días)</th><th>Último avance</th></tr></thead>
        <tbody>${data.map(d => `<tr data-proj="${esc(d.p)}" tabindex="0"><td class="c-desc"><b>${esc(d.p)}</b></td><td data-label="Abiertas">${d.open}</td><td data-label="Vencidas">${d.venc ? `<span class="est" style="background:${EST.vencida.bg};color:${EST.vencida.color}">${d.venc}</span>` : 0}</td><td data-label="Sin respuesta">${d.sinr ? `<span class="est" style="background:${EST.sinrespuesta.bg};color:${EST.sinrespuesta.color}">${d.sinr}</span>` : 0}</td><td data-label="Constructora">${d.cons}</td><td data-label="Alianza">${d.ali}</td><td data-label="Cerradas 7 días">${d.done7}</td><td data-label="Último avance" class="sub">${d.last ? esc(fmtDate(ymd(new Date(d.last.t).toISOString()))) + ': ' + esc(d.last.text.slice(0, 60)) : '—'}</td></tr>`).join('') || '<tr><td colspan="8" class="empty">Sin datos todavía.</td></tr>'}</tbody></table></div></section>`;
  };
  views.reportes.after = root => {
    root.querySelectorAll('[data-proj]').forEach(tr => tr.onclick = () => { ui.proyecto = tr.dataset.proj; setView('proyectos'); });
    root.querySelectorAll('[data-exp]').forEach(b => b.onclick = () => { ui.comite.which = ''; ui.comite.estado = 'abiertos'; exportComite(b.dataset.exp); });
    $('#rpXlsx', root).onclick = async () => {
      try {
        await loadScript(LIBS.xlsx[0]); const X = window.XLSX;
        const ws = X.utils.json_to_sheet(sortRows(tasks.map(rowOf)).map(r => ({ 'Tipo': TIPO[r.tipo].label, 'Descripción': r.title, 'Proyecto': r.project, 'Asignado a': r.asignado === 'Yo' ? userName() : r.asignado, 'Fecha límite': r.due, 'Estado': EST[r.estado].label })));
        ws['!cols'] = [20, 60, 22, 20, 14, 14].map(w => ({ wch: w }));
        const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, 'Tareas');
        saveFile(`tareas-alianza-${todayStr()}.xlsx`, new Blob([X.write(wb, { bookType: 'xlsx', type: 'array' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      } catch (e) { toast('No se pudo exportar: ' + (e?.message || e)); }
    };
  };

  // ---------------------------------------------------------------- Campana de avisos
  function bellItems() {
    const today = todayStr(), out = [];
    tasks.forEach(t => { const r = rowOf(t); if (r.estado === 'vencida') out.push({ id: t.id, ico: '⚠️', text: t.title, sub: `Vencida · ${t.project}` }); else if (!isComite(t) && t.status !== 'done' && t.due === today) out.push({ id: t.id, ico: '📅', text: t.title, sub: `Hoy${t.time ? ' ' + t.time : ''} · ${t.project}` }); else if (r.estado === 'sinrespuesta') out.push({ id: t.id, ico: '⏳', text: t.title, sub: `Sin respuesta · ${comiteOf(t)}` }); });
    ((office.inbox && office.inbox.derechos) || []).filter(d => d.vence && businessDaysLeft(d.vence) <= 3).forEach(d => out.push({ url: d.url, ico: '⚖️', text: d.asunto, sub: `Derecho de petición · vence ${fmtDate(d.vence)}` }));
    return out;
  }
  function renderBell() {
    const n = bellItems().length, b = $('#bellN');
    if (b) { b.textContent = n > 9 ? '9+' : n; b.hidden = !n; }
  }
  function openBell(btn) {
    document.querySelector('.menu-pop')?.remove();
    const items = bellItems(), m = document.createElement('div'); m.className = 'menu-pop bell-pop';
    m.innerHTML = `<div class="bp-head"><b>Avisos</b><small>${items.length}</small></div>${items.length ? items.slice(0, 12).map((x, i) => x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener"><span>${x.ico}</span><span><b>${esc(x.text)}</b><small>${esc(x.sub)}</small></span></a>` : `<button data-bi="${i}"><span>${x.ico}</span><span><b>${esc(x.text)}</b><small>${esc(x.sub)}</small></span></button>`).join('') : '<p class="sub" style="padding:8px 12px">Nada urgente. ¡Al día!</p>'}`;
    document.body.appendChild(m);
    const r = btn.getBoundingClientRect(); m.style.top = (r.bottom + 6) + 'px'; m.style.left = Math.max(8, Math.min(innerWidth - m.offsetWidth - 8, r.right - m.offsetWidth)) + 'px';
    const close = () => { m.remove(); document.removeEventListener('click', outside, true); };
    const outside = e => { if (!m.contains(e.target) && e.target !== btn) close(); };
    setTimeout(() => document.addEventListener('click', outside, true), 0);
    m.querySelectorAll('[data-bi]').forEach(b => b.onclick = () => { const x = items[Number(b.dataset.bi)]; close(); const t = tasks.find(y => y.id === x.id); if (t) isComite(t) ? openComite(t.id) : openTask(t.id); });
  }

  function renderCmdbar() { const b = $('#cmdbar'); if (b) b.hidden = true; }

  // ---------------------------------------------------------------- Vista Repositorio
  ui.repo = { tab: 'entregables', type: '', agent: '', project: '', q: '' };
  views.repo = () => `
    <h1>Repositorio</h1>
    <p class="sub">Todo lo que ha hecho el equipo: comunicados, respuestas, borradores jurídicos y piezas gráficas, más el historial de actividades realizadas.</p>
    <div class="gold-line"></div>
    <div class="seg">
      <button class="${ui.repo.tab === 'entregables' ? 'active' : ''}" data-rtab="entregables">Entregables</button>
      <button class="${ui.repo.tab === 'hechas' ? 'active' : ''}" data-rtab="hechas">Actividades realizadas</button>
    </div>
    <div class="toolbar">
      ${ui.repo.tab === 'entregables' ? `<select id="rType"><option value="">Todo</option><option value="text" ${ui.repo.type === 'text' ? 'selected' : ''}>Textos</option><option value="image" ${ui.repo.type === 'image' ? 'selected' : ''}>Piezas gráficas</option></select>
      <select id="rAgent"><option value="">Todos los agentes</option>${Object.entries(AGENTS).map(([k, a]) => `<option value="${k}" ${ui.repo.agent === k ? 'selected' : ''}>${esc(a.name)} · ${esc(a.role)}</option>`).join('')}</select>` : ''}
      <select id="rProject"><option value="">Todos los proyectos</option>${projects.map(p => `<option ${p === ui.repo.project ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>
      <input id="rQ" placeholder="Buscar…" value="${esc(ui.repo.q)}">
    </div>
    <div id="repoList"><div class="empty">Cargando…</div></div>`;

  views.repo.after = async root => {
    root.querySelectorAll('[data-rtab]').forEach(b => b.onclick = () => { ui.repo.tab = b.dataset.rtab; render(); });
    const bindF = (id, key) => { const el = $(id, root); if (el) el[el.tagName === 'INPUT' ? 'oninput' : 'onchange'] = e => { ui.repo[key] = e.target.value; paint(); }; };
    bindF('#rType', 'type'); bindF('#rAgent', 'agent'); bindF('#rProject', 'project'); bindF('#rQ', 'q');
    let items = [];
    if (ui.repo.tab === 'entregables') items = await repo.all().catch(() => []);
    function paint() {
      const q = norm(ui.repo.q), list = $('#repoList', root);
      if (ui.repo.tab === 'hechas') {
        const done = tasks.filter(t => t.status === 'done' && (!ui.repo.project || t.project === ui.repo.project) && (!q || norm(t.title + t.notes).includes(q)))
          .sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
        list.innerHTML = done.length ? done.map(t => `<div class="repo-row" data-task="${esc(t.id)}">
            <div><b>${esc(t.title)}</b><small>${esc(t.project)}${t.agent ? ' · ' + esc(AGENTS[t.agent]?.name || '') : ''} · terminada ${t.doneAt ? esc(new Date(t.doneAt).toLocaleDateString('es-CO', { timeZone: TZ })) : ''}</small></div>
            <span class="chip green">Hecha</span></div>`).join('') : '<div class="empty">Aún no hay actividades terminadas.</div>';
        list.querySelectorAll('[data-task]').forEach(el => el.onclick = () => openTask(el.dataset.task));
        return;
      }
      const f = items.filter(i => (!ui.repo.type || i.type === ui.repo.type) && (!ui.repo.agent || i.agent === ui.repo.agent) &&
        (!ui.repo.project || i.project === ui.repo.project) && (!q || norm(i.title + ' ' + (i.type === 'text' ? i.content : '')).includes(q)));
      list.innerHTML = f.length ? `<div class="repo-grid">${f.map(i => `
        <article class="repo-card" data-item="${esc(i.id)}">
          ${i.type === 'image' ? `<img src="${i.content}" alt="">` : `<pre>${esc(i.content.slice(0, 260))}</pre>`}
          <div class="rc-body"><b>${esc(i.title)}</b>
            <small>${esc(AGENTS[i.agent]?.name || '')} · ${esc(i.project)} · ${esc(new Date(i.date).toLocaleDateString('es-CO', { timeZone: TZ }))}</small>
            <span class="chip ${i.status === 'aprobado' ? 'green' : 'gold'}">${i.status === 'aprobado' ? 'Aprobado' : 'Borrador'}</span>
          </div>
        </article>`).join('')}</div>` : '<div class="empty">No hay entregables con esos filtros. Cada misión que completa un agente se guarda aquí automáticamente.</div>';
      list.querySelectorAll('[data-item]').forEach(el => el.onclick = () => openRepoItem(items.find(i => i.id === el.dataset.item), () => views.repo.after(root)));
    }
    paint();
  };

  function openRepoItem(item, onChange) {
    const d = $('#viewDialog');
    d.innerHTML = `<div class="vd">
      <header><div><b>${esc(item.title)}</b><small>${esc(AGENTS[item.agent]?.name || '')} · ${esc(item.project)} · ${esc(new Date(item.date).toLocaleString('es-CO', { timeZone: TZ }))}</small></div>
        <button class="p-close" id="vdClose">×</button></header>
      <div class="vd-body">${item.type === 'image' ? `<img src="${item.content}" alt="">` : `<div class="output">${esc(item.content)}</div>`}</div>
      <div class="toolbar">
        ${item.type === 'image' ? '<button class="btn btn-gold btn-sm" id="vdDown">⬇️ Descargar PNG</button>' : '<button class="btn btn-ghost btn-sm" id="vdCopy">Copiar</button><button class="btn btn-ghost btn-sm" id="vdDown">⬇️ Descargar .txt</button>'}
        ${item.status !== 'aprobado' ? '<button class="btn btn-primary btn-sm" id="vdOk">✓ Marcar aprobado</button>' : ''}
        <span class="spacer"></span><button class="btn btn-ghost btn-sm danger" id="vdDel">Eliminar</button>
      </div></div>`;
    d.showModal();
    $('#vdClose', d).onclick = () => d.close();
    const c = $('#vdCopy', d); if (c) c.onclick = () => navigator.clipboard.writeText(item.content).then(() => toast('Copiado.'));
    $('#vdDown', d).onclick = () => {
      const slug = (item.project + '-' + item.title).replace(/\W+/g, '-').toLowerCase().slice(0, 60);
      if (item.type !== 'image') return saveFile(slug + '.txt', item.content);
      if (item.content.startsWith('data:')) return saveFile(slug + '.png', dataUrlToBlob(item.content));
      const img = new Image(); img.crossOrigin = 'anonymous';
      img.onload = () => { const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext('2d').drawImage(img, 0, 0); c.toBlob(b => saveFile(slug + '.png', b), 'image/png'); };
      img.onerror = () => toast('No se pudo preparar la imagen.'); img.src = item.content;
    };
    const ok = $('#vdOk', d); if (ok) ok.onclick = async () => { await approveItem(item); d.close(); onChange?.(); };
    $('#vdDel', d).onclick = e => confirmClick(e.currentTarget, '¿Seguro? Toca otra vez', async () => { await repo.del(item.id); d.close(); onChange?.(); });
  }

  async function approveItem(item) {
    await repo.update(item.id, { status: 'aprobado', approvedAt: Date.now() });
    const t = tasks.find(x => x.id === item.taskId);
    if (t && t.status !== 'done') { t.status = 'done'; t.doneAt = Date.now(); saveTasks(); }
    office.pending = office.pending.filter(i => i.id !== item.id);
    logEvent(item.agent, `Aprobaste «${item.title}»`, true, 'vos');
    toast(t ? 'Aprobado: queda en Entregables y la tarea pasa a Hecho.' : 'Aprobado: queda en Entregables.');
  }

  // ---------------------------------------------------------------- Ajustes
  views.ajustes = () => `
    <h1>Ajustes</h1><div class="gold-line"></div>
    <form class="card workspace" id="setForm">
      <h2 style="margin-top:0">Delegado</h2>
      <label>Tu nombre (para firmas y trazabilidad)<input name="delegate" value="${esc(settings.delegate)}"></label>
      ${HOST_FRAME ? `<h2>Conexiones</h2>
      <div class="notice">Claude: ${HOST.sample ? '<b>conectado</b> con tu cuenta de claude.ai (sin clave de API).' : 'conectando…'}<br>
        Gmail: conector de claude.ai, <b>solo lectura</b>.<br>
        Datos: ${HOST.db ? '<b>sincronizados</b> entre tus dispositivos.' : 'solo en este navegador.'}<br>
        ChatGPT: disponible en la versión instalada con tu clave de OpenAI.</div>
      <div hidden>` : ''}
      <h2>Claude · redacción</h2>
      <label>Clave API de Anthropic<input name="claudeKey" type="password" autocomplete="off" value="${esc(settings.claudeKey)}" placeholder="sk-ant-…"></label>
      <label>Modelo<select name="claudeModel">
        ${['claude-sonnet-5-5', 'claude-opus-5-5', 'claude-haiku-5-5'].map(m => `<option ${m === settings.claudeModel ? 'selected' : ''}>${m}</option>`).join('')}
      </select></label>
      <h2>ChatGPT · piezas gráficas</h2>
      <label>Clave API de OpenAI<input name="openaiKey" type="password" autocomplete="off" value="${esc(settings.openaiKey)}" placeholder="sk-…"></label>
      <label>Modelo de imagen<input name="openaiModel" value="${esc(settings.openaiModel)}"></label>
      <h2>Gmail (solo lectura)</h2>
      <label>Google OAuth Client ID<input name="googleClientId" value="${esc(settings.googleClientId)}" placeholder="xxxx.apps.googleusercontent.com"></label>
      <div class="notice">Las claves se guardan solo en este navegador. Úsala en un equipo personal y no compartas el enlace con las claves cargadas.</div>
      ${HOST_FRAME ? '</div>' : ''}
      <button class="btn btn-primary">Guardar ajustes</button>
    </form>
    <div class="card workspace" style="margin-top:12px">
      <h2 style="margin-top:0">Proyectos</h2>
      <label>Uno por línea<textarea id="projText" rows="8">${esc(projects.join('\n'))}</textarea></label>
      <button class="btn btn-ghost" id="btnProj">Guardar proyectos</button>
      <h2>Logos guardados (${logos.length})</h2>
      <div class="logo-grid">${logos.map((l, i) => `<div class="logo-tile"><img src="${l.dataUrl}" alt=""><div>${esc(l.project)}</div><button class="btn btn-ghost btn-sm danger" data-dellogo="${i}">Quitar</button></div>`).join('') || '<div class="sub" style="grid-column:1/-1">Ninguno.</div>'}</div>
      <h2>Respaldo</h2>
      <div class="toolbar">
        <button class="btn btn-ghost btn-sm" id="btnExport">Exportar respaldo completo (JSON)</button>
        <label class="btn btn-ghost btn-sm" style="margin:0">Importar<input type="file" id="fileImport" accept="application/json" hidden></label>
      </div>
    </div>`;
  views.ajustes.after = root => {
    $('#setForm', root).onsubmit = e => {
      e.preventDefault();
      settings = { ...settings, ...Object.fromEntries(new FormData(e.target)) };
      for (const k of ['claudeKey', 'openaiKey', 'googleClientId', 'delegate']) settings[k] = settings[k].trim();
      store.set('settings', settings); toast('Ajustes guardados.');
    };
    $('#btnProj', root).onclick = () => {
      projects = $('#projText', root).value.split('\n').map(s => s.trim()).filter(Boolean);
      store.set('projects', projects); if (HOST.db) HOST.db.doc('meta/config').set({ projects }).catch(dbFail); toast('Proyectos guardados.'); fillProjectSelect();
    };
    root.querySelectorAll('[data-dellogo]').forEach(b => b.onclick = () => {
      const l = logos[Number(b.dataset.dellogo)];
      if (HOST.db && l.id) { HOST.db.doc('logos/' + l.id).delete().catch(dbFail); if (l.assetId && HOST.assets) HOST.assets.delete(l.assetId).catch(() => {}); }
      logos.splice(Number(b.dataset.dellogo), 1); store.set('logos', logos.filter(x => !x.id)); render();
    });
    $('#btnExport', root).onclick = async () => {
      const entregables = await repo.all().catch(() => []);
      saveFile(`alianza-tareas-${todayStr()}.json`, JSON.stringify({ tasks, projects, entregables }, null, 2));
    };
    $('#fileImport', root).onchange = e => {
      const f = e.target.files[0]; if (!f) return;
      f.text().then(txt => {
        const d = JSON.parse(txt);
        if (Array.isArray(d.tasks)) { tasks = d.tasks; saveTasks(); }
        if (Array.isArray(d.projects)) { projects = d.projects; store.set('projects', projects); }
        if (Array.isArray(d.entregables)) d.entregables.forEach(i => repo.put(i));
        toast('Datos importados.'); render();
      }).catch(() => toast('Archivo no válido.'));
    };
  };

  // ---------------------------------------------------------------- Diálogo de tarea
  const dlg = $('#taskDialog'), form = $('#taskForm');
  let editingId = null;
  function fillProjectSelect() { form.project.innerHTML = projectOptions(); }

  function openTask(id, preset = {}) {
    editingId = id;
    const t = id ? tasks.find(x => x.id === id) : { title: '', project: ui.filterProject || projects[0], status: 'todo', priority: 'media', due: '', time: '', remind: '', notes: '', ...preset };
    fillProjectSelect();
    if (!projects.includes(t.project)) form.project.insertAdjacentHTML('beforeend', `<option>${esc(t.project)}</option>`);
    form.category.innerHTML = catOptions(t.category || guessCat(t.title || ''));
    for (const k of ['title', 'project', 'agent', 'status', 'priority', 'due', 'time', 'remind', 'notes', 'responsable']) form[k].value = t[k] ?? ({ status: 'todo', priority: 'media' }[k] || '');
    $('#taskSteps').innerHTML = (t.steps && t.steps.length ? `<b>Cómo proceder</b><ol>${t.steps.map(x => `<li>${esc(x)}</li>`).join('')}</ol>` : '') +
      (t.legalDue ? `<div class="notice">Plazo legal: vence el <b>${esc(fmtDate(t.legalDue))}</b> (radicado ${esc(fmtDate(t.received))}).</div>` : '') +
      (t.input && t.input !== t.title ? `<details><summary>Texto original</summary><div class="output">${esc(t.input)}</div></details>` : '');
    $('#taskDialogTitle').textContent = id ? 'Editar tarea' : 'Nueva tarea';
    $('#taskDialogSub').textContent = id ? `${t.project || 'General / AGI'} · creada ${t.created ? new Date(t.created).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric', timeZone: TZ }) : ''}` : 'Completa los datos y guarda';
    $('.tdlg-body', dlg).scrollTop = 0;
    $('#btnDeleteTask').hidden = !id;
    $('#btnCalTask').hidden = !id || !t.due;
    if (id && t.due) $('#btnCalTask').href = googleCalendarUrl(t);
    dlg.showModal();
  }

  form.addEventListener('submit', e => {
    if (e.submitter?.value !== 'save') return;
    const data = Object.fromEntries(new FormData(form));
    if (data.due && !validDay(data.due)) { e.preventDefault(); toast('La fecha no es válida. Revisa el año.'); return; }
    if (editingId) {
      const t = tasks.find(x => x.id === editingId);
      if (t.due !== data.due || t.time !== data.time || t.remind !== data.remind) t.notified = false;
      if (data.status === 'done' && t.status !== 'done') t.doneAt = Date.now();
      Object.assign(t, data);
    } else {
      tasks.push({ id: uid(), created: Date.now(), ...data, doneAt: data.status === 'done' ? Date.now() : undefined });
    }
    saveTasks(); render(); toast('Tarea guardada.');
  });
  $('#btnDeleteTask').onclick = e => confirmClick(e.currentTarget, '¿Seguro? Toca otra vez', () => {
    tasks = tasks.filter(t => t.id !== editingId); saveTasks(); dlg.close(); render();
  });
  $('#btnNewTask').onclick = () => openTask(null);

  // ---------------------------------------------------------------- Navegación
  function setView(v) { ui.view = v; ui.receipts = []; document.body.classList.remove('nav-open'); document.querySelector('.menu-pop')?.remove(); render(); window.scrollTo(0, 0); }
  function renderView() {
    const root = $('#view');
    root.classList.toggle('wide', isOfficeView() || ui.view === 'inicio');
    root.innerHTML = views[ui.view]();
    views[ui.view].after?.(root);
    document.querySelectorAll('#sidebar [data-view]').forEach(b => b.classList.toggle('active', b.dataset.view === ui.view && (b.dataset.dest || '') === (ui.view === 'comite' ? (ui.comite.only || '') : '')));
    const hn = $('#helloName'); if (hn) hn.textContent = firstName();
    const un = $('#userName'); if (un) un.textContent = userName();
    const ua = $('#userAv'); if (ua) ua.textContent = initials(userName());
    renderBell();
  }
  function render() { renderView(); renderCmdbar(); }
  document.querySelectorAll('#sidebar [data-view]').forEach(b => b.onclick = () => { if (b.dataset.view === 'comite') { ui.comite.only = b.dataset.dest || ''; ui.comite.dest = b.dataset.dest || ui.comite.dest; ui.comite.which = ''; } if (b.dataset.view === 'proyectos') ui.proyecto = null; setView(b.dataset.view); });
  $('#menuBtn').onclick = () => document.body.classList.toggle('nav-open');
  $('#navScrim').onclick = () => document.body.classList.remove('nav-open');
  $('#bellBtn').onclick = e => openBell(e.currentTarget);
  setInterval(() => { if (ui.view === 'inicio' && !document.hidden) renderHero(); renderBell(); }, 30000);
  $('#btnSettings').onclick = () => setView('ajustes');

  render();
  checkReminders();
  function dailySummary() {
  if (store.get('lastDaily', '') !== todayStr()) {
    const open = tasks.filter(t => t.status !== 'done' && t.kind !== 'comite'), td = todayStr();
    const cmt = tasks.filter(t => t.kind === 'comite' && t.estado !== 'resuelto');
    const msg = `${open.length} tareas pendientes · ${open.filter(t => t.due === td).length} para hoy · ${open.filter(t => t.due && t.due < td).length} vencidas · ${cmt.length} temas de comité abiertos${cmt.some(t => t.estado === 'sinrespuesta') ? ` (${cmt.filter(t => t.estado === 'sinrespuesta').length} sin respuesta)` : ''}`;
    if (!HOST_FRAME && 'Notification' in window && Notification.permission === 'granted') new Notification('Resumen del día – Alianza', { body: msg });
    setTimeout(() => toast('☀️ ' + msg), 600);
    store.set('lastDaily', todayStr());
  }
  }
  if (!HOST_FRAME) dailySummary();
  setInterval(checkReminders, 30000);
  bootHost();
  if (!HOST_FRAME && 'serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
