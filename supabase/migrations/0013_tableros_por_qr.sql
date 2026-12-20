-- Petrus QR — tableros físicos dentro de cada QR.
-- Ejecutar en Supabase → SQL Editor (después de 0012).
--
-- Un QR es un TIPO de tablero (un plano). Dentro de él viven los tableros
-- físicos que comparten ese plano y ese QR impreso: 20 tableros de
-- telecomunicaciones = 1 QR con 20 tableros, cada uno con su serial.
--
-- boards                    tableros de cada QR (serial único dentro del QR).
-- accounts.boards_per_qr    máximo de tableros por QR según el plan
--                           (10 000 o más = sin límite).
-- work_orders.board_id      cada trabajo es de un tablero físico.
-- field_reports.board_id    cada aviso puede quedar ligado a un tablero.
--
-- Los tableros que ya se habían cargado en un QR (qr_codes.board_serial) se
-- copian como su primer tablero. Esas columnas quedan sin uso.

alter table public.accounts
  add column if not exists boards_per_qr integer not null default 20 check (boards_per_qr between 0 and 100000);

create table if not exists public.boards (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null references auth.users(id) on delete cascade,
  qr_id      uuid not null references public.qr_codes(id) on delete cascade,
  serial     text not null check (char_length(serial) between 1 and 60),
  name       text check (char_length(name) <= 120),
  location   text check (char_length(location) <= 160),
  notes      text check (char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists boards_qr_serial_uq on public.boards (qr_id, upper(serial));
create index if not exists boards_owner_idx on public.boards (owner_id, qr_id);

drop trigger if exists boards_touch on public.boards;
create trigger boards_touch before update on public.boards
  for each row execute function public.touch_updated_at();

-- El dueño ve sus tableros; crear, editar y borrar lo hace el servidor tras
-- validar la cuenta y el límite del plan.
alter table public.boards enable row level security;
revoke all on public.boards from anon, authenticated;
grant select on public.boards to authenticated;
grant all on public.boards to service_role;

drop policy if exists "dueño ve sus tableros" on public.boards;
create policy "dueño ve sus tableros" on public.boards
  for select to authenticated using (owner_id = auth.uid());

alter table public.work_orders
  add column if not exists board_id uuid references public.boards(id) on delete set null;
create index if not exists work_orders_board_idx on public.work_orders (board_id, created_at desc);

alter table public.field_reports
  add column if not exists board_id uuid references public.boards(id) on delete set null;
create index if not exists field_reports_board_idx on public.field_reports (board_id, created_at desc);

-- Lo ya cargado: el serial de cada QR pasa a ser su primer tablero.
insert into public.boards (owner_id, qr_id, serial, location)
select q.owner_id, q.id, upper(trim(q.board_serial)), q.board_location
from public.qr_codes q
where coalesce(trim(q.board_serial), '') <> ''
on conflict do nothing;

update public.work_orders w set board_id = b.id
from public.boards b
where w.board_id is null and b.qr_id = w.qr_id and upper(b.serial) = upper(w.board_serial);

update public.field_reports r set board_id = b.id
from public.boards b
where r.board_id is null and b.qr_id = r.qr_id and upper(b.serial) = upper(r.board_serial);

-- ─── Transferir un QR también lleva sus tableros y trabajos ───────────────
create or replace function public.transfer_qr(p_transfer uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  t   public.qr_transfers;
  old_prefix text;
  new_prefix text;
  old_jobs text;
  new_jobs text;
begin
  select * into t from public.qr_transfers where id = p_transfer for update;
  if not found or t.status <> 'pendiente' then
    raise exception 'La transferencia ya no está pendiente' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.qr_codes where id = t.qr_id and owner_id = t.from_owner) then
    raise exception 'El QR ya no pertenece a quien lo ofreció' using errcode = 'P0001';
  end if;

  old_prefix := t.from_owner::text || '/' || t.qr_id::text || '/';
  new_prefix := t.to_owner::text   || '/' || t.qr_id::text || '/';
  old_jobs   := t.from_owner::text || '/trabajos/';
  new_jobs   := t.to_owner::text   || '/trabajos/';

  update public.qr_codes set owner_id = t.to_owner where id = t.qr_id;

  update public.qr_versions set
    owner_id      = t.to_owner,
    pages         = replace(pages::text, old_prefix, new_prefix)::jsonb,
    original_path = replace(original_path, old_prefix, new_prefix),
    index_path    = replace(index_path, old_prefix, new_prefix)
  where qr_id = t.qr_id;

  update public.field_reports set
    owner_id   = t.to_owner,
    photo_path = replace(photo_path, t.from_owner::text || '/avisos/', t.to_owner::text || '/avisos/')
  where qr_id = t.qr_id;

  update public.field_report_events set owner_id = t.to_owner
  where report_id in (select id from public.field_reports where qr_id = t.qr_id);

  update public.boards set owner_id = t.to_owner where qr_id = t.qr_id;

  update public.work_orders set
    owner_id      = t.to_owner,
    before_photos = coalesce((select array_agg(replace(p, old_jobs, new_jobs)) from unnest(before_photos) p), '{}'),
    after_photos  = coalesce((select array_agg(replace(p, old_jobs, new_jobs)) from unnest(after_photos) p), '{}')
  where qr_id = t.qr_id;

  update public.qr_transfers set status = 'aceptada', decided_at = now() where id = p_transfer;
end;
$$;

revoke all on function public.transfer_qr(uuid) from public, anon, authenticated;
grant execute on function public.transfer_qr(uuid) to service_role;
