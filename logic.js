// Lógica pura de la pula (sin DOM), reutilizada por la UI y las pruebas.

export const START_POINTS = 100;
export const DEFAULT_MAX_OUTS = 4;
export const DEFAULT_STAKE = 20;

// Eventos:
//  {type:'round', winner:id, deltas:{id:puntosQueSeLeQuedaron}, busted:[ids]}
//     winner ganó la mano (resta 0); los de `busted` no libraron y salen sin importar sus puntos.
//  {type:'reentry', pid, score}
// Regla: quien queda con puntaje negativo (o no libró) sale; con 0 exacto se salva ("libra").
// Los demás también libran. Los eliminados pueden re-entrar con el puntaje del que libró con menos.
export function computeState(pula) {
  const scores = {};
  const out = {};
  const reentry = {};
  const stats = {};
  for (const p of pula.players) {
    scores[p] = pula.start ?? START_POINTS;
    out[p] = false;
    stats[p] = { rounds: 0, handWins: 0, eliminated: 0, reentries: 0 };
  }

  for (const ev of pula.events) {
    if (ev.type === 'round') {
      const busted = new Set(ev.busted ?? []);
      for (const p of pula.players) {
        if (out[p]) continue;
        if (p !== ev.winner && !busted.has(p)) scores[p] -= Number(ev.deltas?.[p]) || 0;
        stats[p].rounds++;
      }
      if (ev.winner && stats[ev.winner]) stats[ev.winner].handWins++;

      const newlyOut = pula.players.filter((p) => !out[p] && p !== ev.winner && (busted.has(p) || scores[p] < 0));
      for (const p of newlyOut) {
        out[p] = true;
        stats[p].eliminated++;
      }
      const survivors = pula.players.filter((p) => !out[p]);
      const floor = survivors.length ? Math.min(...survivors.map((p) => scores[p])) : (pula.start ?? START_POINTS);
      for (const p of newlyOut) reentry[p] = floor;
    } else if (ev.type === 'reentry' && stats[ev.pid]) {
      scores[ev.pid] = Number(ev.score);
      out[ev.pid] = false;
      stats[ev.pid].reentries++;
      delete reentry[ev.pid];
    }
  }

  const active = pula.players.filter((p) => !out[p]);
  const maxOuts = pula.maxOuts ?? DEFAULT_MAX_OUTS;
  // Con límite, la salida número maxOuts es definitiva (0 = amistoso, sin límite).
  const final = {};
  for (const p of pula.players) final[p] = out[p] && maxOuts > 0 && stats[p].eliminated >= maxOuts;
  return { scores, out, final, active, stats, reentry };
}

// Puntaje de re-entrada: el del que libró con menos puntos en la mano en que salió.
export function suggestedReentry(pula, pid, state = computeState(pula)) {
  if (state.reentry[pid] != null) return state.reentry[pid];
  if (!state.active.length) return pula.start ?? START_POINTS;
  return Math.min(...state.active.map((p) => state.scores[p]));
}

// Ganador sugerido cuando solo queda un jugador activo.
export function autoWinner(state) {
  return state.active.length === 1 ? state.active[0] : null;
}

// Cada jugador pone la apuesta y el ganador se lleva el bote: cada perdedor le debe la apuesta al ganador.
export function pulaPayments(pula) {
  if (!pula.finished || !pula.winner) return [];
  const amount = pula.stake ?? DEFAULT_STAKE;
  return pula.players.filter((p) => p !== pula.winner).map((from) => ({ from, to: pula.winner, amount }));
}

// Pulas terminadas que todavía no se han cobrado.
export const unpaid = (pulas) => pulas.filter((p) => p.finished && !p.paid);

// Balance neto por jugador y la lista mínima de pagos para saldar varias pulas (una sentada).
export function settle(pulas) {
  const net = {};
  for (const pula of pulas) {
    for (const p of pula.players) net[p] ??= 0;
    for (const { from, to, amount } of pulaPayments(pula)) {
      net[from] -= amount;
      net[to] += amount;
    }
  }
  const debtors = Object.entries(net).filter(([, v]) => v < 0).map(([id, v]) => ({ id, v: -v })).sort((a, b) => b.v - a.v);
  const creditors = Object.entries(net).filter(([, v]) => v > 0).map(([id, v]) => ({ id, v })).sort((a, b) => b.v - a.v);
  const transfers = [];
  let i = 0, j = 0;
  while (i < debtors.length && j < creditors.length) {
    const amount = Math.min(debtors[i].v, creditors[j].v);
    transfers.push({ from: debtors[i].id, to: creditors[j].id, amount });
    debtors[i].v -= amount;
    creditors[j].v -= amount;
    if (debtors[i].v === 0) i++;
    if (creditors[j].v === 0) j++;
  }
  return { net, transfers };
}

// Vista previa de una mano antes de guardarla.
export function previewRound(pula, winner, deltas, busted = []) {
  const probe = { ...pula, events: [...pula.events, { type: 'round', winner, deltas, busted }] };
  const before = computeState(pula);
  const after = computeState(probe);
  return {
    scores: after.scores,
    eliminated: before.active.filter((p) => after.out[p]),
    reentry: after.reentry,
  };
}

// Estadísticas por jugador. year = null para histórico.
export function buildRanking(players, pulas, year = null, minGames = 0) {
  const rows = new Map(
    players.map((p) => [
      p.id,
      { id: p.id, name: p.name, played: 0, wins: 0, pct: 0, handWins: 0, eliminated: 0, reentries: 0, streak: 0, bestStreak: 0, net: 0 },
    ]),
  );

  const finished = pulas
    .filter((x) => x.finished && (year == null || String(x.date).startsWith(String(year))))
    .sort((a, b) => String(a.date).localeCompare(String(b.date)) || (a.createdAt ?? 0) - (b.createdAt ?? 0));

  for (const pula of finished) {
    const st = computeState(pula);
    for (const { from, to, amount } of pulaPayments(pula)) {
      if (rows.has(from)) rows.get(from).net -= amount;
      if (rows.has(to)) rows.get(to).net += amount;
    }
    for (const pid of pula.players) {
      const r = rows.get(pid);
      if (!r) continue;
      r.played++;
      r.handWins += st.stats[pid].handWins;
      r.eliminated += st.stats[pid].eliminated;
      r.reentries += st.stats[pid].reentries;
      if (pula.winner === pid) {
        r.wins++;
        r.streak++;
        r.bestStreak = Math.max(r.bestStreak, r.streak);
      } else {
        r.streak = 0;
      }
    }
  }

  const list = [...rows.values()].filter((r) => r.played > 0);
  for (const r of list) r.pct = (r.wins / r.played) * 100;
  const qualified = (r) => r.played >= minGames;
  return list
    .sort((a, b) => Number(qualified(b)) - Number(qualified(a)) || b.pct - a.pct || b.wins - a.wins || a.played - b.played)
    .map((r) => ({ ...r, qualified: qualified(r) }));
}

// Mezcla local/remoto por id; gana el updatedAt más reciente (los borrados son marcas, no se eliminan).
export function mergeRecords(local, remote) {
  const l = new Map(local.map((x) => [x.id, x]));
  const r = new Map(remote.map((x) => [x.id, x]));
  const merged = [];
  const toPush = [];
  let changed = false;
  for (const id of new Set([...l.keys(), ...r.keys()])) {
    const a = l.get(id);
    const b = r.get(id);
    if (a && (!b || (a.updatedAt ?? 0) > (b.updatedAt ?? 0))) {
      merged.push(a);
      toPush.push(a);
    } else {
      merged.push(b);
      if (!a || (b.updatedAt ?? 0) > (a.updatedAt ?? 0)) changed = true;
    }
  }
  return { merged, toPush, changed };
}
