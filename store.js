import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';
import { mergeRecords } from './logic.js';

// Local primero: todo se guarda en el celular y se sincroniza con Supabase cuando hay internet.
export const cloudEnabled = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

const KEY = 'pulas-tracker-v2';
export const uuid = () =>
  globalThis.crypto?.randomUUID?.() ??
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 3) | 8).toString(16);
  });

const load = () => JSON.parse(localStorage.getItem(KEY) || 'null') ?? { players: [], pulas: [], lastSync: 0 };
const save = (d) => localStorage.setItem(KEY, JSON.stringify(d));
const live = (a) => a.filter((x) => !x.deleted);

const playerFromRow = (r) => ({ id: r.id, name: r.name, deleted: r.deleted, updatedAt: Number(r.updated_at) });
const playerToRow = (p) => ({ id: p.id, name: p.name, deleted: !!p.deleted, updated_at: p.updatedAt });
const pulaFromRow = (r) => ({
  id: r.id, date: r.played_at, start: r.start_points, players: r.players, events: r.events,
  finished: r.finished, winner: r.winner_id, deleted: r.deleted, updatedAt: Number(r.updated_at),
  maxOuts: r.max_outs, stake: r.stake, paid: r.paid,
  createdAt: Date.parse(r.created_at) || 0,
});
const pulaToRow = (p) => ({
  id: p.id, played_at: p.date, start_points: p.start, players: p.players, events: p.events,
  finished: p.finished, winner_id: p.winner ?? null, deleted: !!p.deleted, updated_at: p.updatedAt,
  max_outs: p.maxOuts ?? 4, stake: p.stake ?? 20, paid: !!p.paid,
});

export async function createStore({ onRemoteChange = () => {}, onStatus = () => {} } = {}) {
  let sb = null;
  let syncing = false;

  const pending = () => {
    const d = load();
    return [...d.players, ...d.pulas].filter((x) => (x.updatedAt ?? 0) > d.lastSync).length;
  };

  async function client() {
    if (!cloudEnabled) return null;
    if (sb) return sb;
    try {
      const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
      sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    } catch {
      sb = null; // sin internet y sin caché: se reintenta después
    }
    return sb;
  }

  const check = ({ data, error }) => {
    if (error) throw new Error(error.message);
    return data;
  };

  async function sync() {
    if (syncing || !cloudEnabled || !navigator.onLine) return onStatus(status());
    syncing = true;
    try {
      const c = await client();
      if (!c) return;
      const { session } = check(await c.auth.getSession());
      if (!session) return;
      const d = load();
      const [rp, ru] = await Promise.all([c.from('players').select('*'), c.from('pulas').select('*')]);
      const mp = mergeRecords(d.players, check(rp).map(playerFromRow));
      const mu = mergeRecords(d.pulas, check(ru).map(pulaFromRow));
      if (mp.toPush.length) check(await c.from('players').upsert(mp.toPush.map(playerToRow)));
      if (mu.toPush.length) check(await c.from('pulas').upsert(mu.toPush.map(pulaToRow)));
      d.players = mp.merged;
      d.pulas = mu.merged;
      d.lastSync = Date.now();
      save(d);
      if (mp.changed || mu.changed) onRemoteChange();
    } catch (e) {
      onStatus({ ...status(), error: e.message });
      return;
    } finally {
      syncing = false;
    }
    onStatus(status());
  }

  const status = () => ({ cloud: cloudEnabled, online: navigator.onLine, pending: pending() });
  const touch = (x) => ({ ...x, updatedAt: Date.now() });
  const mutate = (fn) => {
    const d = load();
    fn(d);
    save(d);
    onStatus(status());
    sync();
  };

  addEventListener('online', sync);
  addEventListener('offline', () => onStatus(status()));
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && sync());

  return {
    cloudEnabled,
    status,
    sync,
    async listPlayers() { return live(load().players).sort((a, b) => a.name.localeCompare(b.name)); },
    async listPulas() { return live(load().pulas); },
    async addPlayer(name) { mutate((d) => d.players.push(touch({ id: uuid(), name }))); },
    async deletePlayer(id) { mutate((d) => (d.players = d.players.map((p) => (p.id === id ? touch({ ...p, deleted: true }) : p)))); },
    async savePula(pula) {
      mutate((d) => {
        const i = d.pulas.findIndex((p) => p.id === pula.id);
        if (i >= 0) d.pulas[i] = touch({ ...d.pulas[i], ...pula });
        else d.pulas.push(touch({ ...pula, createdAt: Date.now() }));
      });
    },
    async deletePula(id) { mutate((d) => (d.pulas = d.pulas.map((p) => (p.id === id ? touch({ ...p, deleted: true }) : p)))); },
    async session() {
      const c = await client();
      if (!c) return null;
      try { return check(await c.auth.getSession()).session; } catch { return null; }
    },
    async signIn(email, password) {
      const c = await client();
      if (!c) throw new Error('Se necesita internet para iniciar sesión');
      check(await c.auth.signInWithPassword({ email, password }));
      await sync();
    },
    async signOut() { const c = await client(); if (c) await c.auth.signOut(); },
  };
}
