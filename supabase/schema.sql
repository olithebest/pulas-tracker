-- Ejecuta este script en Supabase > SQL Editor.
-- Los borrados son lógicos (deleted) y updated_at (ms) resuelve conflictos entre celulares.

create table if not exists players (
  id uuid primary key,
  name text not null,
  deleted boolean not null default false,
  updated_at bigint not null default 0
);

create table if not exists pulas (
  id uuid primary key,
  played_at date not null default current_date,
  start_points int not null default 100,
  players jsonb not null default '[]',   -- ids de jugadores
  events jsonb not null default '[]',    -- manos y re-entradas
  finished boolean not null default false,
  winner_id uuid,
  max_outs int not null default 4,       -- salidas para quedar eliminado (0 = amistoso, sin límite)
  stake int not null default 20,         -- lo que pone cada jugador; el ganador se lleva el bote
  paid boolean not null default false,   -- la pula ya se cobró (sale de Cuentas)
  deleted boolean not null default false,
  updated_at bigint not null default 0,
  created_at timestamptz not null default now()
);

-- Si la tabla ya existía de una versión anterior:
alter table pulas add column if not exists paid boolean not null default false;

alter table players enable row level security;
alter table pulas enable row level security;

-- Proyectos nuevos de Supabase no exponen las tablas a la API por defecto.
grant select, insert, update, delete on players, pulas to authenticated;

-- Solo la cuenta familiar (usuario autenticado) puede leer y escribir.
create policy "familia players" on players for all to authenticated using (true) with check (true);
create policy "familia pulas" on pulas for all to authenticated using (true) with check (true);
