-- Petrus QR — trabajos de mantenimiento por tablero.
-- Ejecutar en Supabase → SQL Editor (después de 0011).
--
-- qr_codes.board_serial / board_location  cada QR es un tablero: su N° de serie
--                      y dónde está. Se muestran al técnico y en los trabajos.
-- accounts.feat_jobs   función contratable «Trabajos de mantenimiento».
-- work_orders          trabajos que el administrador asigna a un tablero
--                      (nivel menor / medio / mayor, con su lista de tareas).
--                      El técnico lo cierra desde el QR con su nombre, fotos de
--                      antes y después y el resultado de cada tarea.
--                      Fotos en el bucket privado: <owner_id>/trabajos/<id>/…
--                      Al borrar el QR, el trabajo se conserva (qr_id = null).

alter table public.qr_codes
  add column if not exists board_serial   text check (char_length(board_serial) <= 60),
  add column if not exists board_location text check (char_length(board_location) <= 160);

alter table public.accounts
  add column if not exists feat_jobs boolean not null default false;

alter table public.quote_requests
  add column if not exists feat_jobs boolean not null default false;

create table if not exists public.work_orders (
  id             uuid primary key default gen_random_uuid(),
  owner_id       uuid not null references auth.users(id) on delete cascade,
  qr_id          uuid references public.qr_codes(id) on delete set null,
  -- Datos del tablero al crear el trabajo (se conservan si el QR cambia o se borra).
  qr_title       text check (char_length(qr_title) <= 120),
  board_serial   text check (char_length(board_serial) <= 60),
  board_location text check (char_length(board_location) <= 160),
  level          text not null check (level in ('menor', 'medio', 'mayor')),
  instructions   text check (char_length(instructions) <= 2000),
  checklist      jsonb not null default '[]'::jsonb,   -- ["Limpieza de polvo", …]
  hours_mode     text not null default '24h' check (hours_mode in ('24h', 'dia', 'noche')),
  status         text not null default 'pendiente'
                 check (status in ('pendiente', 'realizado', 'parcial', 'no_realizado', 'cancelado')),
  created_by     text check (char_length(created_by) <= 200),  -- correo de quien lo creó
  created_at     timestamptz not null default now(),
  -- Cierre (lo completa el técnico en terreno)
  closed_at      timestamptz,
  done_by        text check (char_length(done_by) <= 120),
  done_phone     text check (char_length(done_phone) <= 40),
  results        jsonb,                                 -- [{ "task": "…", "state": "hecho" | "no_aplica" | "pendiente" }]
  tech_comment   text check (char_length(tech_comment) <= 2000),
  before_photos  text[] not null default '{}',
  after_photos   text[] not null default '{}',
  client_hash    text check (char_length(client_hash) <= 64),
  updated_at     timestamptz not null default now()
);

create index if not exists work_orders_owner_idx on public.work_orders (owner_id, status, created_at desc);
create index if not exists work_orders_qr_idx    on public.work_orders (qr_id, status);

drop trigger if exists work_orders_touch on public.work_orders;
create trigger work_orders_touch before update on public.work_orders
  for each row execute function public.touch_updated_at();

-- El dueño ve sus trabajos; todo lo demás lo hace el servidor tras validar.
alter table public.work_orders enable row level security;
revoke all on public.work_orders from anon, authenticated;
grant select on public.work_orders to authenticated;
grant all on public.work_orders to service_role;

drop policy if exists "dueño ve sus trabajos" on public.work_orders;
create policy "dueño ve sus trabajos" on public.work_orders
  for select to authenticated using (owner_id = auth.uid());
