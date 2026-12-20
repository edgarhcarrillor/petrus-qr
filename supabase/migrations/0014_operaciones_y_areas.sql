-- Petrus QR — estructura del cliente: operación › sitio › sector › QR.
-- Ejecutar en Supabase → SQL Editor (después de 0013).
--
-- operations   la operación del cliente («Minera Punta del Cobre»).
-- areas        dentro de cada operación, en dos niveles:
--                sitio   (parent_id nulo): Mina A, Mina B, Planta A…
--                sector  (parent_id = sitio): Superficie, Subterránea…
--              Cada una con su tipo: mina, planta, superficie, subterranea u otra.
-- qr_codes.area_id   cada QR (tipo de tablero) cuelga de un sitio o de un sector.
--
-- qr_codes.client_label deja de escribirse a mano: lo mantiene la base como
-- «Operación › Sitio › Sector» para que avisos, trabajos y exportaciones lo
-- muestren. Los QR que ya tenían «Cliente / instalación» pasan a una operación
-- con ese nombre y un sitio «General», para reordenarlos después.

create table if not exists public.operations (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null references auth.users(id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 80),
  created_at timestamptz not null default now()
);
create unique index if not exists operations_owner_name_uq on public.operations (owner_id, lower(name));

-- Sin «on delete»: no se borra una operación con sitios, ni un sitio con sectores.
create table if not exists public.areas (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null references auth.users(id) on delete cascade,
  operation_id uuid not null references public.operations(id),
  parent_id    uuid references public.areas(id),
  name         text not null check (char_length(name) between 1 and 80),
  kind         text not null default 'otra' check (kind in ('mina', 'planta', 'superficie', 'subterranea', 'otra')),
  created_at   timestamptz not null default now()
);
create unique index if not exists areas_name_uq
  on public.areas (operation_id, coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name));
create index if not exists areas_owner_idx on public.areas (owner_id, operation_id);
create index if not exists areas_parent_idx on public.areas (parent_id);

-- Solo dos niveles: un sector cuelga de un sitio de la misma operación y cuenta.
create or replace function public.check_area_parent() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  p public.areas;
begin
  if new.parent_id is null then
    return new;
  end if;
  select * into p from public.areas where id = new.parent_id;
  if not found or p.parent_id is not null or p.operation_id <> new.operation_id or p.owner_id <> new.owner_id
     or p.id = new.id or exists (select 1 from public.areas c where c.parent_id = new.id) then
    raise exception 'Un sector solo puede estar dentro de un sitio de la misma operación' using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists areas_parent_check on public.areas;
create trigger areas_parent_check before insert or update of parent_id, operation_id on public.areas
  for each row execute function public.check_area_parent();

-- Un área no se borra mientras tenga QR.
alter table public.qr_codes
  add column if not exists area_id uuid references public.areas(id);
create index if not exists qr_codes_area_idx on public.qr_codes (area_id);

-- La ruta completa cabe en la etiqueta.
alter table public.qr_codes drop constraint if exists qr_codes_client_label_check;
alter table public.qr_codes add constraint qr_codes_client_label_check check (char_length(client_label) <= 250);

-- El dueño ve su estructura; crear, editar y borrar lo hace el servidor.
alter table public.operations enable row level security;
alter table public.areas enable row level security;
revoke all on public.operations, public.areas from anon, authenticated;
grant select on public.operations, public.areas to authenticated;
grant all on public.operations, public.areas to service_role;

drop policy if exists "dueño ve sus operaciones" on public.operations;
create policy "dueño ve sus operaciones" on public.operations
  for select to authenticated using (owner_id = auth.uid());
drop policy if exists "dueño ve sus áreas" on public.areas;
create policy "dueño ve sus áreas" on public.areas
  for select to authenticated using (owner_id = auth.uid());

-- ─── Etiqueta «Operación › Sitio › Sector» del QR ──────────────────────────
create or replace function public.area_path(p_area uuid) returns text
language sql stable security definer set search_path = public as $$
  select left(o.name || coalesce(' › ' || p.name, '') || ' › ' || a.name, 250)
  from public.areas a
  join public.operations o on o.id = a.operation_id
  left join public.areas p on p.id = a.parent_id
  where a.id = p_area;
$$;

create or replace function public.qr_area_label() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.area_id is null then
    if tg_op = 'UPDATE' and old.area_id is not null then
      new.client_label := null;
    end if;
    return new;
  end if;
  -- El área tiene que ser de la misma cuenta que el QR.
  if not exists (select 1 from public.areas where id = new.area_id and owner_id = new.owner_id) then
    raise exception 'Área inválida' using errcode = '23514';
  end if;
  new.client_label := public.area_path(new.area_id);
  return new;
end;
$$;

drop trigger if exists qr_codes_area_label on public.qr_codes;
create trigger qr_codes_area_label before insert or update of area_id, owner_id on public.qr_codes
  for each row execute function public.qr_area_label();

-- Renombrar una operación, un sitio o un sector actualiza la etiqueta de sus QR.
create or replace function public.refresh_area_labels() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.qr_codes q set client_label = public.area_path(q.area_id)
  where q.area_id in (
    select a.id from public.areas a
    where (tg_table_name = 'operations' and a.operation_id = new.id)
       or (tg_table_name = 'areas' and (a.id = new.id or a.parent_id = new.id))
  );
  return null;
end;
$$;

drop trigger if exists operations_rename on public.operations;
create trigger operations_rename after update of name on public.operations
  for each row when (old.name is distinct from new.name) execute function public.refresh_area_labels();
drop trigger if exists areas_rename on public.areas;
create trigger areas_rename after update of name on public.areas
  for each row when (old.name is distinct from new.name) execute function public.refresh_area_labels();

-- ─── Lo ya cargado: «Cliente / instalación» → operación + área «General» ───
insert into public.operations (owner_id, name)
select distinct q.owner_id, left(trim(q.client_label), 80)
from public.qr_codes q
where coalesce(trim(q.client_label), '') <> ''
on conflict do nothing;

insert into public.areas (owner_id, operation_id, name, kind)
select o.owner_id, o.id, 'General', 'otra'
from public.operations o
where not exists (select 1 from public.areas a where a.operation_id = o.id)
on conflict do nothing;

update public.qr_codes q set area_id = a.id
from public.operations o join public.areas a on a.operation_id = o.id and a.name = 'General'
where q.area_id is null
  and o.owner_id = q.owner_id
  and lower(o.name) = lower(left(trim(q.client_label), 80));

-- ─── Transferir un QR: la estructura es de cada cuenta, queda sin área ─────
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

  update public.qr_codes set owner_id = t.to_owner, area_id = null where id = t.qr_id;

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
