import { createStore, uuid } from './store.js';
import {
  computeState, suggestedReentry, autoWinner, previewRound, buildRanking, settle, unpaid,
  START_POINTS, DEFAULT_MAX_OUTS, DEFAULT_STAKE,
} from './logic.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const today = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD en hora local
const money = (n) => `${n < 0 ? '−' : ''}$${Math.abs(n)}`;

const ui = { tab: 'ranking', year: String(new Date().getFullYear()), minGames: 3, openId: null, editIdx: null, status: null, loggedIn: false };
let store, players = [], pulas = [];

const nameOf = (id) => players.find((p) => p.id === id)?.name ?? '(borrado)';
const maxOutsOf = (p) => p.maxOuts ?? DEFAULT_MAX_OUTS;
const stakeOf = (p) => p.stake ?? DEFAULT_STAKE;

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (t.hidden = true), 3500);
}

async function run(fn) {
  try {
    await fn();
    await refresh();
  } catch (e) {
    toast('Error: ' + e.message);
  }
}

async function refresh() {
  [players, pulas] = await Promise.all([store.listPlayers(), store.listPulas()]);
  render();
}

// Evita redibujar mientras se escribe en un formulario.
const typing = () => /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName ?? '');

// ---------- Navegación ----------
function syncBadge() {
  const s = ui.status;
  if (!s?.cloud) return '<span class="badge">📱 Solo en este celular</span>';
  if (!ui.loggedIn) return '<span class="badge">☁️ Nube sin conectar</span>';
  if (s.error) return '<span class="badge bad">⚠️ Error de sync</span>';
  if (!s.online) return `<span class="badge">📴 Sin red${s.pending ? ` · ${s.pending} por subir` : ''}</span>`;
  return s.pending ? `<span class="badge">⏳ ${s.pending} por subir</span>` : '<span class="badge ok">☁️ Sincronizado</span>';
}

function renderNav() {
  const tabs = [['ranking', '🏆', 'Ranking'], ['pulas', '🃏', 'Pulas'], ['accounts', '💵', 'Cuentas'], ['history', '📜', 'Historial'], ['players', '👥', 'Jugadores']];
  if (store.cloudEnabled) tabs.push(['cloud', '☁️', 'Nube']);
  $('#nav').innerHTML = tabs.map(([k, i, l]) => `<button data-act="tab" data-tab="${k}" class="${ui.tab === k ? 'on' : ''}"><span>${i}</span>${l}</button>`).join('');
  $('#status').innerHTML = syncBadge();
}

// ---------- Vistas ----------
function yearOptions() {
  const years = new Set([String(new Date().getFullYear())]);
  pulas.forEach((p) => years.add(String(p.date).slice(0, 4)));
  return ['all', ...[...years].sort().reverse()];
}

function viewRanking() {
  const year = ui.year === 'all' ? null : ui.year;
  const rows = buildRanking(players, pulas, year, ui.minGames);
  const body = rows.map((r, i) => `
    <tr class="${r.qualified ? '' : 'low'}">
      <td>${r.qualified ? i + 1 : '–'}. ${i === 0 && r.qualified ? '<span class="crown">👑</span> ' : ''}${esc(r.name)}</td>
      <td>${r.played}</td><td>${r.wins}</td><td><b>${r.pct.toFixed(0)}%</b></td>
      <td class="${r.net < 0 ? 'bad' : r.net > 0 ? 'ok' : ''}"><b>${money(r.net)}</b></td>
      <td>${r.streak}</td><td>${r.bestStreak}</td><td>${r.handWins}</td><td>${r.eliminated}</td><td>${r.reentries}</td>
    </tr>`).join('');
  return `
  <div class="card">
    <div class="row">
      <label class="field">Año <select data-bind="year">${yearOptions().map((y) => `<option value="${y}" ${y === ui.year ? 'selected' : ''}>${y === 'all' ? 'Histórico' : y}</option>`).join('')}</select></label>
      <label class="field">Mínimo de pulas para clasificar <input type="number" min="0" value="${ui.minGames}" data-bind="minGames"></label>
    </div>
    ${rows.length ? `<div class="scroll"><table>
      <tr><th>Jugador</th><th>Jug.</th><th>Gan.</th><th>%</th><th>Dinero</th><th>Racha</th><th>Mejor</th><th>Manos</th><th>Elim.</th><th>Re-ent.</th></tr>
      ${body}</table></div>
      <p class="mut">Manos = manos ganadas (se acabó las cartas). Dinero = lo ganado menos lo pagado. Los jugadores con menos pulas que el mínimo aparecen atenuados al final.</p>`
      : '<p class="mut">Todavía no hay pulas terminadas en este periodo.</p>'}
  </div>`;
}

function viewPlayers() {
  const used = new Set(pulas.flatMap((p) => p.players));
  return `
  <div class="card">
    <h2>Jugadores</h2>
    <form class="row" data-form="addPlayer"><input class="grow" name="name" placeholder="Nombre" required maxlength="30"><button class="btn">Agregar</button></form>
    ${players.map((p) => `<div class="pay"><span>${esc(p.name)}</span>
      ${used.has(p.id) ? '<span class="mut">con historial</span>' : `<button class="btn del sm" data-act="delPlayer" data-id="${p.id}">Borrar</button>`}</div>`).join('') || '<p class="mut">Agrega a los jugadores de la familia.</p>'}
  </div>`;
}

function viewCloud() {
  const s = ui.status ?? store.status();
  if (ui.loggedIn) {
    return `<div class="card"><h2>Nube</h2>
      <p>${syncBadge()}</p>
      <p class="mut">Los datos se guardan siempre en el celular y se suben solos cuando hay internet (WiFi o datos).</p>
      ${s.error ? `<p class="bad">${esc(s.error)}</p>` : ''}
      <div class="row"><button class="btn" data-act="syncNow">Sincronizar ahora</button><button class="btn sec" data-act="signout">Cerrar sesión</button></div></div>`;
  }
  return `<div class="card"><h2>Conectar a la nube</h2>
    <p class="mut">Usa la cuenta familiar para que todos los celulares compartan las mismas pulas. Se necesita internet solo para entrar la primera vez.</p>
    <form data-form="login"><div class="row"><input class="grow" name="email" type="email" placeholder="Correo" required></div>
    <div class="row"><input class="grow" name="password" type="password" placeholder="Contraseña" required></div>
    <button class="btn">Entrar</button></form></div>`;
}

function viewPulas() {
  const open = pulas.filter((p) => !p.finished);
  const cur = pulas.find((p) => p.id === ui.openId);
  if (cur) return viewPula(cur);
  return `
  <div class="card">
    <h2>Nueva pula</h2>
    ${players.length < 2 ? '<p class="mut">Agrega al menos 2 jugadores en la pestaña Jugadores.</p>' : `
    <form data-form="newPula">
      <div class="row">${players.map((p) => `<label class="chip"><input type="checkbox" name="p" value="${p.id}"> ${esc(p.name)}</label>`).join('')}</div>
      <div class="row">
        <label class="field">Fecha <input type="date" name="date" value="${today()}" required></label>
        <label class="field">Puntos iniciales <input type="number" name="start" value="${START_POINTS}" min="1"></label>
        <label class="field">Apuesta por jugador $ <input type="number" name="stake" value="${DEFAULT_STAKE}" min="0"></label>
        <label class="field">Salidas para eliminar <input type="number" name="maxOuts" value="${DEFAULT_MAX_OUTS}" min="0"></label>
      </div>
      <p class="mut">Salidas para eliminar: a la salida número N ya no se puede re-entrar. Pon 0 para jugar amistoso, sin límite.</p>
      <button class="btn">Empezar</button>
    </form>`}
  </div>
  <div class="card"><h2>En curso</h2>
    ${open.map((p) => `<div class="pay"><span>${esc(p.date)} · ${p.players.map(nameOf).map(esc).join(', ')}</span><button class="btn sec sm" data-act="open" data-id="${p.id}">Abrir</button></div>`).join('') || '<p class="mut">No hay pulas en curso.</p>'}
  </div>`;
}

function scoreTable(pula, st) {
  const max = maxOutsOf(pula);
  return `<div class="scroll"><table><tr><th>Jugador</th><th>Puntos</th><th>Salidas</th><th></th></tr>
    ${pula.players.map((id) => {
      let action = '';
      if (st.final[id]) action = '<span class="bad">Eliminado</span>';
      else if (st.out[id] && !pula.finished) action = `<button class="btn sm sec" data-act="reentry" data-pid="${id}">Re-entrar con ${suggestedReentry(pula, id, st)}</button>`;
      return `<tr>
      <td class="${st.out[id] ? 'out' : ''}">${pula.winner === id ? '<span class="crown">🏆</span> ' : ''}${esc(nameOf(id))}</td>
      <td><b>${st.out[id] ? '—' : st.scores[id]}</b></td>
      <td class="mut">${st.stats[id].eliminated}${max ? `/${max}` : ''}</td>
      <td>${action}</td></tr>`;
    }).join('')}
  </table></div>`;
}

function roundForm(pula, index = null) {
  const editing = index !== null;
  const base = { ...pula, events: pula.events.slice(0, editing ? index : pula.events.length) };
  const st = computeState(base);
  const ev = editing ? pula.events[index] : null;
  const number = base.events.filter((e) => e.type === 'round').length + 1;
  const rows = st.active.map((id) => {
    const busted = Boolean(ev?.busted?.includes(id));
    const val = ev && ev.winner !== id && !busted && ev.deltas?.[id] != null ? ev.deltas[id] : '';
    return `<div class="hand-row">
      <span class="who">${esc(nameOf(id))}</span>
      <input type="number" min="0" name="d_${id}" value="${val}" placeholder="puntos" inputmode="numeric" data-pid="${id}">
      <label class="opt"><input type="checkbox" name="nl_${id}" ${busted ? 'checked' : ''}> No libró</label>
      <label class="opt win"><input type="radio" name="winner" value="${id}" ${ev?.winner === id ? 'checked' : ''} required> Ganó</label>
    </div>`;
  }).join('');
  return `<form data-form="round" data-index="${editing ? index : ''}" class="${editing ? 'edit-box' : 'card'}">
    <h2>${editing ? `Editando mano ${number}` : `Mano ${number}`}</h2>
    <p class="mut">Marca quién <b>ganó</b> la mano. A los demás escríbeles los puntos que les quedaron, o marca <b>No libró</b> si no se salvaron.</p>
    ${rows}
    <div id="preview" class="mut"></div>
    <div class="row"><button class="btn">${editing ? 'Guardar cambios' : 'Guardar mano'}</button>
    ${editing ? '<button type="button" class="btn sec" data-act="cancelEdit">Cancelar</button>' : (pula.events.length ? '<button type="button" class="btn sec" data-act="undo">Deshacer último</button>' : '')}</div>
  </form>`;
}

function viewPula(pula) {
  const st = computeState(pula);
  const suggested = autoWinner(st);
  const max = maxOutsOf(pula);
  const maxed = pula.players.filter((id) => st.final[id]);
  let controls = '';
  if (!pula.finished) {
    controls = `
    ${maxed.length ? `<div class="notice">
      <b>${maxed.map((id) => esc(nameOf(id))).join(', ')}</b> ya salió ${max} veces y queda eliminado. ¿Esta pula permite seguir entrando?
      <div class="row"><button class="btn sm" data-act="unlimit">Sí, es amistoso: sin límite</button></div></div>` : ''}
    ${ui.editIdx === null ? roundForm(pula) : ''}
    <div class="card"><h2>Terminar pula</h2>
      <div class="row">
        <select id="winner">${pula.players.map((id) => `<option value="${id}" ${id === (suggested ?? '') ? 'selected' : ''}>${esc(nameOf(id))}</option>`).join('')}</select>
        <button class="btn" data-act="finish">Ganó esta pula</button>
      </div>
      ${suggested ? `<p class="ok">Solo queda ${esc(nameOf(suggested))} en juego.</p>` : ''}
    </div>`;
  }
  const finishedControls = pula.finished ? `
  <div class="card"><h2>Corregir pula</h2>
    <p class="mut">¿Se marcó mal al ganador o se terminó por accidente?</p>
    <div class="row">
      <select id="winnerFix">${pula.players.map((id) => `<option value="${id}" ${id === pula.winner ? 'selected' : ''}>${esc(nameOf(id))}</option>`).join('')}</select>
      <button class="btn" data-act="fixWinner">Cambiar ganador</button>
    </div>
    <div class="row"><button class="btn sec" data-act="reopenPula">↩️ Reabrir pula para seguir jugando</button></div>
  </div>` : '';
  return `
  <div class="row"><button class="btn sec sm" data-act="back">← Volver</button>
    <span class="mut">${esc(pula.date)}${pula.finished ? ' · terminada' : ''} · apuesta ${money(stakeOf(pula))} · ${max ? `elimina a las ${max} salidas` : 'sin límite de salidas'}</span></div>
  <div class="card"><h2>Marcador</h2>${scoreTable(pula, st)}</div>
  ${controls}
  ${finishedControls}
  <div class="card"><h2>Manos</h2>${manosList(pula)}</div>
  <button class="btn del sm" data-act="delPula" data-id="${pula.id}">Borrar pula</button>`;
}

function manosList(pula) {
  if (!pula.events.length) return '<p class="mut">Aún sin manos.</p>';
  let n = 0;
  return pula.events.map((e, i) => {
    if (e.type === 'round') n++;
    if (i === ui.editIdx && e.type === 'round') return roundForm(pula, i);
    return eventLine(e, i, n);
  }).join('') + '<p class="mut">Si corriges una mano, todo lo que sigue se recalcula.</p>';
}

function eventLine(e, i, n) {
  const actions = `<span class="evt-actions">${e.type === 'round' ? `<button class="btn sec sm" data-act="editHand" data-idx="${i}">Editar</button>` : ''}<button class="btn del sm" data-act="delEvent" data-idx="${i}">Borrar</button></span>`;
  if (e.type === 'reentry') return `<div class="pay"><span>🔁 ${esc(nameOf(e.pid))} re-entra con ${e.score}</span>${actions}</div>`;
  const busted = new Set(e.busted ?? []);
  const parts = [
    ...Object.entries(e.deltas ?? {}).filter(([id, v]) => v > 0 && id !== e.winner && !busted.has(id)).map(([id, v]) => `${esc(nameOf(id))} −${v}`),
    ...[...busted].map((id) => `<span class="bad">${esc(nameOf(id))} no libró</span>`),
  ];
  return `<div class="pay"><span>#${n} ${e.winner ? `<b class="ok">${esc(nameOf(e.winner))} ganó</b> · ` : ''}${parts.join(', ') || 'sin cambios'}</span>${actions}</div>`;
}

function viewHistory() {
  const done = pulas.filter((p) => p.finished).sort((a, b) => String(b.date).localeCompare(String(a.date)) || (b.createdAt ?? 0) - (a.createdAt ?? 0));
  const cur = pulas.find((p) => p.id === ui.openId);
  if (cur) return viewPula(cur);
  return `<div class="card"><h2>Historial</h2>
    ${done.map((p) => `<div class="pay"><span>${esc(p.date)} · <span class="crown">🏆</span> ${esc(nameOf(p.winner))} <span class="mut">(${p.players.map(nameOf).map(esc).join(', ')})</span></span>
      <button class="btn sec sm" data-act="open" data-id="${p.id}">Ver</button></div>`).join('') || '<p class="mut">Sin pulas terminadas.</p>'}</div>`;
}

// Cuentas: todas las pulas terminadas que aún no se han cobrado (pueden ser de varias sentadas).
function viewAccounts() {
  const pending = unpaid(pulas).sort((a, b) => String(a.date).localeCompare(String(b.date)) || (a.createdAt ?? 0) - (b.createdAt ?? 0));
  const paidDates = [...new Set(pulas.filter((p) => p.finished && p.paid).map((p) => p.date))].sort().reverse();
  const open = pulas.filter((p) => !p.finished).length;
  const { net, transfers } = settle(pending);
  const ids = Object.keys(net).sort((a, b) => net[b] - net[a]);

  const paidCard = paidDates.length ? `
  <div class="card"><h2>Ya pagado</h2>
    ${paidDates.map((d) => {
      const n = pulas.filter((p) => p.finished && p.paid && p.date === d).length;
      return `<div class="pay"><span>${esc(d)} <span class="mut">(${n} pula${n === 1 ? '' : 's'})</span></span><button class="btn sec sm" data-act="reopenPaid" data-date="${esc(d)}">Reabrir</button></div>`;
    }).join('')}
  </div>` : '';

  if (!pending.length) {
    return `<div class="card"><h2>Cuentas</h2><p class="mut">No hay nada pendiente. Cuando termines una pula aparecerá aquí quién le debe a quién.</p>${open ? `<p class="mut">Hay ${open} pula(s) en curso que todavía no cuentan.</p>` : ''}</div>${paidCard}`;
  }
  return `
  ${open ? `<p class="mut">Hay ${open} pula(s) en curso que todavía no cuentan.</p>` : ''}
  <div class="card"><h2>Quién le paga a quién</h2>
    ${transfers.length ? transfers.map((t) => `<div class="pay"><span><b>${esc(nameOf(t.from))}</b> le paga a <b>${esc(nameOf(t.to))}</b></span><span class="amt">${money(t.amount)}</span></div>`).join('') : '<p class="mut">Todos están a mano.</p>'}
    <div class="row"><button class="btn" data-act="markPaid">✅ Marcar todo como pagado</button></div>
    <p class="mut">Al pagar, las cuentas se limpian pero las pulas se quedan en el ranking y el historial.</p>
  </div>
  <div class="card"><h2>Balance</h2>
    ${ids.map((id) => `<div class="pay"><span>${esc(nameOf(id))}</span><span class="amt ${net[id] < 0 ? 'bad' : net[id] > 0 ? 'ok' : ''}">${net[id] > 0 ? '+' : ''}${money(net[id])}</span></div>`).join('')}
  </div>
  <div class="card"><h2>Pulas pendientes</h2>
    ${pending.map((p) => `<div class="pay"><span>${esc(p.date)} · <span class="crown">🏆</span> ${esc(nameOf(p.winner))} <span class="mut">(${p.players.length} jugadores)</span></span><span class="amt ok">+${money(stakeOf(p) * (p.players.length - 1))}</span></div>`).join('')}
  </div>
  ${paidCard}`;
}

function render() {
  renderNav();
  const views = { ranking: viewRanking, pulas: viewPulas, accounts: viewAccounts, history: viewHistory, players: viewPlayers, cloud: viewCloud };
  $('#app').innerHTML = views[ui.tab]();
  document.querySelectorAll('[data-form="round"]').forEach(updateRoundForm);
}

// ---------- Acciones ----------
const savePula = (p) => store.savePula(p);
const curPula = () => pulas.find((p) => p.id === ui.openId);

// Lee el formulario de mano (nueva o en edición) contra el estado previo a esa mano.
function readRound(form, pula) {
  const fd = new FormData(form);
  const idx = form.dataset.index === '' ? pula.events.length : Number(form.dataset.index);
  const base = { ...pula, events: pula.events.slice(0, idx) };
  const winner = fd.get('winner');
  const deltas = {};
  const busted = [];
  const missing = [];
  for (const id of computeState(base).active) {
    if (id === winner) { deltas[id] = 0; continue; }
    if (fd.get('nl_' + id)) { busted.push(id); continue; }
    const raw = fd.get('d_' + id);
    if (raw === null || raw === '') { missing.push(id); deltas[id] = 0; continue; }
    deltas[id] = Math.max(0, Number(raw) || 0);
  }
  return { base, idx, winner, deltas, busted, missing };
}

// Desactiva lo que no aplica (el ganador no captura puntos; "No libró" tampoco) y actualiza la vista previa.
function updateRoundForm(form) {
  const pula = curPula();
  if (!form || !pula) return;
  for (const row of form.querySelectorAll('.hand-row')) {
    const won = row.querySelector('input[type=radio]').checked;
    const nl = row.querySelector('input[type=checkbox]');
    const pts = row.querySelector('input[type=number]');
    if (won) nl.checked = false;
    nl.disabled = won;
    pts.disabled = won || nl.checked;
  }
  const { base, winner, deltas, busted } = readRound(form, pula);
  const box = form.querySelector('#preview');
  if (!winner) return (box.textContent = '');
  const pv = previewRound(base, winner, deltas, busted);
  const live = computeState(base).active.filter((id) => !pv.eliminated.includes(id));
  box.innerHTML =
    live.map((id) => `${esc(nameOf(id))}: <b>${pv.scores[id]}</b>`).join(' · ') +
    (pv.eliminated.length
      ? `<br><span class="bad">Salen: ${pv.eliminated.map((id) => esc(nameOf(id))).join(', ')}</span> · re-entran con ${pv.reentry[pv.eliminated[0]]}`
      : '');
}

const onRoundForm = (ev) => updateRoundForm(ev.target.closest?.('[data-form="round"]'));
document.addEventListener('input', onRoundForm);
document.addEventListener('change', onRoundForm);

document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-act]');
  if (!el) return;
  const { act, id, pid, tab } = el.dataset;
  const pula = curPula();

  if (act === 'tab') { ui.tab = tab; ui.openId = null; ui.editIdx = null; render(); }
  else if (act === 'open') { ui.openId = id; ui.editIdx = null; render(); }
  else if (act === 'back') { ui.openId = null; ui.editIdx = null; render(); }
  else if (act === 'editHand') { ui.editIdx = Number(el.dataset.idx); render(); }
  else if (act === 'cancelEdit') { ui.editIdx = null; render(); }
  else if (act === 'delEvent' && pula) {
    if (!confirm('¿Borrar este movimiento? Lo que sigue se recalcula.')) return;
    const idx = Number(el.dataset.idx);
    ui.editIdx = null;
    run(() => savePula({ ...pula, events: pula.events.filter((_, i) => i !== idx) }));
  } else if (act === 'fixWinner' && pula) {
    const winner = $('#winnerFix').value;
    if (winner === pula.winner) return toast('Ese ya es el ganador');
    const msg = pula.paid ? 'Esta pula ya estaba pagada. Al cambiar el ganador volverá a las cuentas pendientes. ¿Continuar?' : `¿Cambiar el ganador a ${nameOf(winner)}?`;
    if (confirm(msg)) run(() => savePula({ ...pula, winner, paid: false }));
  } else if (act === 'reopenPula' && pula) {
    const msg = pula.paid ? 'Esta pula ya estaba pagada. Al reabrirla saldrá de las cuentas hasta que se vuelva a terminar. ¿Continuar?' : '¿Reabrir la pula para seguir jugando?';
    if (confirm(msg)) run(() => savePula({ ...pula, finished: false, winner: null, paid: false }));
  }
  else if (act === 'syncNow') { store.sync().then(() => toast('Sincronizado')); }
  else if (act === 'markPaid') {
    const list = unpaid(pulas);
    if (confirm(`¿Marcar como pagadas ${list.length} pula(s)? Las cuentas quedarán en cero.`)) run(async () => { for (const p of list) await savePula({ ...p, paid: true }); });
  } else if (act === 'reopenPaid') {
    const list = pulas.filter((p) => p.finished && p.paid && p.date === el.dataset.date);
    run(async () => { for (const p of list) await savePula({ ...p, paid: false }); });
  }
  else if (act === 'signout') { store.signOut().then(() => { ui.loggedIn = false; render(); }); }
  else if (act === 'delPlayer') { if (confirm('¿Borrar jugador?')) run(() => store.deletePlayer(id)); }
  else if (act === 'delPula') { if (confirm('¿Borrar esta pula?')) { ui.openId = null; run(() => store.deletePula(id)); } }
  else if (act === 'undo' && pula) {
    run(() => savePula({ ...pula, events: pula.events.slice(0, -1) }));
  } else if (act === 'unlimit' && pula) {
    run(() => savePula({ ...pula, maxOuts: 0 }));
  } else if (act === 'reentry' && pula) {
    const st = computeState(pula);
    if (st.final[pid]) return toast('Ya llegó al límite de salidas');
    run(() => savePula({ ...pula, events: [...pula.events, { type: 'reentry', pid, score: suggestedReentry(pula, pid, st) }] }));
  } else if (act === 'finish' && pula) {
    const winner = $('#winner').value;
    run(() => savePula({ ...pula, finished: true, winner }));
  }
});

document.addEventListener('change', (ev) => {
  const b = ev.target.dataset.bind;
  if (b === 'year') { ui.year = ev.target.value; render(); }
  if (b === 'minGames') { ui.minGames = Math.max(0, Number(ev.target.value) || 0); render(); }
});

document.addEventListener('submit', async (ev) => {
  const form = ev.target.closest('[data-form]');
  if (!form) return;
  ev.preventDefault();
  const fd = new FormData(form);
  const kind = form.dataset.form;

  if (kind === 'addPlayer') {
    const name = String(fd.get('name')).trim();
    if (!name) return;
    if (players.some((p) => p.name.toLowerCase() === name.toLowerCase())) return toast('Ya existe ese nombre');
    run(() => store.addPlayer(name));
  } else if (kind === 'newPula') {
    const chosen = fd.getAll('p');
    if (chosen.length < 2) return toast('Elige al menos 2 jugadores');
    const pula = {
      id: uuid(), date: fd.get('date'), start: Number(fd.get('start')) || START_POINTS,
      stake: Math.max(0, Number(fd.get('stake')) || 0), maxOuts: Math.max(0, Math.floor(Number(fd.get('maxOuts')) || 0)),
      players: chosen, events: [], finished: false, winner: null,
    };
    run(async () => { await savePula(pula); ui.openId = pula.id; });
  } else if (kind === 'round') {
    const pula = curPula();
    const { idx, winner, deltas, busted, missing } = readRound(form, pula);
    if (!winner) return toast('Marca quién ganó la mano');
    if (missing.length) return toast(`Falta capturar: ${missing.map(nameOf).join(', ')}`);
    const event = { type: 'round', winner, deltas, busted };
    const events = [...pula.events];
    if (form.dataset.index === '') events.push(event);
    else events[idx] = event;
    ui.editIdx = null;
    run(() => savePula({ ...pula, events }));
  } else if (kind === 'login') {
    try {
      await store.signIn(fd.get('email'), fd.get('password'));
      ui.loggedIn = true;
      toast('Conectado');
      render();
    } catch (e) {
      toast('No se pudo entrar: ' + e.message);
    }
  }
});

// ---------- Arranque ----------
(async function main() {
  try {
    store = await createStore({
      onRemoteChange: () => !typing() && refresh(),
      onStatus: (s) => { ui.status = s; if (!typing()) renderNav(); },
    });
    ui.status = store.status();
    await refresh();
    ui.loggedIn = Boolean(await store.session());
    renderNav();
    store.sync();
  } catch (e) {
    $('#app').innerHTML = `<div class="card bad">Error al iniciar: ${esc(e.message)}</div>`;
  }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
