import assert from 'node:assert/strict';
import { computeState, previewRound, suggestedReentry, buildRanking, mergeRecords, settle, unpaid } from '../logic.js';

const pula = (events, players = ['a', 'b', 'c']) => ({ players, start: 100, events, finished: false });
const round = (winner, deltas) => ({ type: 'round', winner, deltas });

// Mano normal: el ganador no resta, los demás sí.
let st = computeState(pula([round('a', { a: 0, b: 30, c: 10 })]));
assert.deepEqual(st.scores, { a: 100, b: 70, c: 90 });
assert.equal(st.stats.a.handWins, 1);

// Eliminación: b se queda con >= sus puntos, sale y re-entra con el puntaje más bajo de quienes libraron.
st = computeState(pula([round('a', { a: 0, b: 60, c: 20 }), round('c', { a: 40, b: 50, c: 0 })]));
assert.equal(st.out.b, true);
assert.deepEqual(st.active, ['a', 'c']);
assert.equal(st.scores.a, 60);
assert.equal(st.scores.c, 80);
assert.equal(suggestedReentry(pula([]), 'b', st), 60);

// Re-entrada y su registro.
const p2 = pula([round('a', { a: 0, b: 60, c: 20 }), round('c', { a: 40, b: 50, c: 0 }), { type: 'reentry', pid: 'b', score: 60 }]);
st = computeState(p2);
assert.equal(st.out.b, false);
assert.equal(st.scores.b, 60);
assert.equal(st.stats.b.reentries, 1);

// Quedar en 0 exacto salva; en -1 se sale.
st = computeState(pula([round('a', { a: 0, b: 100, c: 101 })]));
assert.equal(st.out.b, false);
assert.equal(st.scores.b, 0);
assert.equal(st.out.c, true);
assert.equal(st.reentry.c, 0);

// Límite de salidas: la 4ª salida es definitiva; con maxOuts 0 (amistoso) se puede re-entrar siempre.
const lim = (events, extra = {}) => ({ ...pula(events), ...extra });
const losing = round('a', { a: 0, b: 101, c: 0 });
st = computeState(lim([losing, { type: 'reentry', pid: 'b', score: 0 }, losing, { type: 'reentry', pid: 'b', score: 0 }, losing], { maxOuts: 3 }));
assert.equal(st.stats.b.eliminated, 3);
assert.equal(st.final.b, true);
st = computeState(lim([losing, { type: 'reentry', pid: 'b', score: 0 }, losing], { maxOuts: 3 }));
assert.equal(st.final.b, false);
st = computeState(lim([losing, { type: 'reentry', pid: 'b', score: 0 }, losing, { type: 'reentry', pid: 'b', score: 0 }, losing], { maxOuts: 0 }));
assert.equal(st.final.b, false);

// Cuentas: cada perdedor le paga la apuesta al ganador; los pagos se simplifican.
const f = (winner, ps, stake) => ({ ...pula([], ps), finished: true, winner, stake });
let s = settle([f('a', ['a', 'b', 'c'], 20), f('b', ['a', 'b', 'c'], 20), f('a', ['a', 'b'], 20)]);
assert.deepEqual(s.net, { a: 40, b: 0, c: -40 });
assert.deepEqual(s.transfers, [{ from: 'c', to: 'a', amount: 40 }]);
s = settle([f('a', ['a', 'b', 'c'], 20), f('b', ['a', 'b', 'c'], 20), f('c', ['a', 'b', 'c'], 20)]);
assert.deepEqual(s.transfers, []);
assert.equal(settle([{ ...f('a', ['a', 'b'], 20), finished: false }]).transfers.length, 0);
assert.equal(settle([f('a', ['a', 'b'])]).net.b, -20);

// Las pulas pagadas salen de las cuentas pero no del ranking.
const paidPula = { ...f('a', ['a', 'b'], 20), paid: true };
const pend = unpaid([paidPula, f('b', ['a', 'b'], 20), { ...f('a', ['a', 'b'], 20), finished: false }]);
assert.equal(pend.length, 1);
assert.deepEqual(settle(pend).transfers, [{ from: 'a', to: 'b', amount: 20 }]);
assert.equal(buildRanking([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], [{ ...paidPula, date: '2026-03-01' }], 2026)[0].wins, 1);

// "No libró": sale aunque no se capture un puntaje, y la salida cuenta y permite re-entrar.
st = computeState(pula([{ type: 'round', winner: 'a', deltas: { b: 5 }, busted: ['c'] }]));
assert.equal(st.out.c, true);
assert.equal(st.out.b, false);
assert.equal(st.scores.b, 95);
assert.equal(st.stats.c.eliminated, 1);
assert.equal(st.reentry.c, 95);
assert.equal(previewRound(pula([]), 'a', { b: 5 }, ['c']).eliminated[0], 'c');
// El ganador nunca queda fuera aunque venga marcado como no libró.
assert.equal(computeState(pula([{ type: 'round', winner: 'a', deltas: {}, busted: ['a'] }])).out.a, false);
// Editar una mano pasada recalcula todo lo posterior.
const evs = [round('a', { b: 30, c: 10 }), round('b', { a: 20, c: 40 })];
assert.deepEqual(computeState(pula(evs)).scores, { a: 80, b: 70, c: 50 });
const fixed = [{ ...evs[0], deltas: { b: 10, c: 10 } }, evs[1]];
assert.deepEqual(computeState(pula(fixed)).scores, { a: 80, b: 90, c: 50 });

// Vista previa no modifica la pula.
const pv = previewRound(pula([]), 'a', { a: 0, b: 150, c: 5 });
assert.deepEqual(pv.eliminated, ['b']);
assert.equal(pv.reentry.b, 95);

// Ranking: el mínimo de pulas deja a 1/1 detrás.
const players = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }];
const done = (date, winner, ps) => ({ ...pula([], ps), date, finished: true, winner });
const r = buildRanking(players, [done('2026-01-01', 'a', ['a', 'b']), done('2026-01-02', 'a', ['a', 'b']), done('2026-01-03', 'b', ['b'])], 2026, 2);
assert.equal(r[0].id, 'a');
assert.equal(r[0].pct, 100);
assert.equal(r.find((x) => x.id === 'b').qualified, true);
assert.equal(buildRanking(players, [done('2025-05-05', 'a', ['a', 'b'])], 2026).length, 0);

// Sincronización: gana el más reciente y se detecta qué subir.
const m = mergeRecords(
  [{ id: '1', updatedAt: 5 }, { id: '2', updatedAt: 1 }, { id: '3', updatedAt: 1 }],
  [{ id: '1', updatedAt: 3 }, { id: '2', updatedAt: 9 }, { id: '4', updatedAt: 1 }],
);
assert.deepEqual(m.toPush.map((x) => x.id).sort(), ['1', '3']);
assert.equal(m.merged.length, 4);
assert.equal(m.merged.find((x) => x.id === '2').updatedAt, 9);
assert.equal(m.changed, true);

console.log('OK');
