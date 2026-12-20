-- Petrus QR — reemplazar un QR comprometido, pedir el N° de serie para reportar
-- y marcar avisos como spam. Ejecutar en Supabase → SQL Editor (después de 0014).

-- ─── Códigos retirados ──────────────────────────────────────────────────────
-- Al reemplazar un QR, su código viejo queda aquí: /q/<viejo> ya no muestra el
-- plano, solo «Este QR fue reemplazado». Se cuenta quién lo sigue escaneando.
create table if not exists public.qr_retired_slugs (
  slug        text primary key,
  qr_id       uuid not null references public.qr_codes(id) on delete cascade,
  retired_at  timestamptz not null default now(),
  hits        integer not null default 0,
  last_hit_at timestamptz
);
create index if not exists qr_retired_slugs_qr_idx on public.qr_retired_slugs (qr_id, retired_at desc);

alter table public.qr_retired_slugs enable row level security;
revoke all on public.qr_retired_slugs from anon, authenticated;
grant select on public.qr_retired_slugs to authenticated;
grant all on public.qr_retired_slugs to service_role;

drop policy if exists "dueño ve los códigos retirados de sus QR" on public.qr_retired_slugs;
create policy "dueño ve los códigos retirados de sus QR" on public.qr_retired_slugs
  for select to authenticated
  using (exists (select 1 from public.qr_codes q where q.id = qr_id and q.owner_id = auth.uid()));

-- Escaneo de un código retirado: suma uno y dice si existía.
create or replace function public.hit_retired_slug(p_slug text) returns boolean
language sql security definer set search_path = public as $$
  with u as (
    update public.qr_retired_slugs set hits = hits + 1, last_hit_at = now()
    where slug = p_slug returning 1
  )
  select exists (select 1 from u);
$$;
revoke all on function public.hit_retired_slug(text) from public, anon, authenticated;
grant execute on function public.hit_retired_slug(text) to service_role;

-- ─── Pedir el N° de serie del tablero para reportar ────────────────────────
-- Con esto activo, el visor no muestra la lista de seriales: el técnico escribe
-- el de la placa y solo se acepta si es un tablero de este QR.
alter table public.qr_codes
  add column if not exists report_serial_required boolean not null default false;

-- ─── Avisos marcados como spam ─────────────────────────────────────────────
-- No se borran (quedan como registro), pero salen de la bandeja y de los contadores.
alter table public.field_reports drop constraint if exists field_reports_status_check;
alter table public.field_reports add constraint field_reports_status_check
  check (status in ('nuevo', 'leido', 'en_reparacion', 'solucionado', 'spam'));

alter table public.field_report_events drop constraint if exists field_report_events_status_check;
alter table public.field_report_events add constraint field_report_events_status_check
  check (status in ('nuevo', 'leido', 'en_reparacion', 'solucionado', 'spam'));
