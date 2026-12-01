-- Petrus QR — avisos de técnicos (retroalimentación de terreno) y contactos
-- de la página promocional.
-- Ejecutar en Supabase → SQL Editor (después de 0008).
--
-- field_reports  avisos que deja un técnico desde el visor (/v/<slug>) cuando
--                la cuenta tiene feat_feedback. Llegan al panel del dueño
--                del QR con estado: nuevo → leido → en_reparacion → solucionado.
--                Foto opcional en el bucket privado: <owner_id>/avisos/<id>.jpg
-- leads          interesados que dejan sus datos en la página promocional (/)
--                o llegan desde «Compartir Petrus QR» en el visor (?ref=<slug>).
--
-- El visor es público: los avisos y contactos los inserta solo el servidor
-- (service role) tras validar. El dueño ve y cambia el estado de sus avisos.

create table if not exists public.field_reports (
  id             uuid primary key default gen_random_uuid(),
  qr_id          uuid not null references public.qr_codes(id) on delete cascade,
  owner_id       uuid not null references auth.users(id) on delete cascade,
  version_id     uuid references public.qr_versions(id) on delete set null,
  category       text not null check (category in ('falla', 'dano', 'plano', 'otro')),
  marquilla      text check (char_length(marquilla) <= 40),
  page_label     text check (char_length(page_label) <= 120),
  message        text not null check (char_length(message) between 1 and 1000),
  reporter_name  text check (char_length(reporter_name) <= 80),
  reporter_phone text check (char_length(reporter_phone) <= 40),
  photo_path     text,
  status         text not null default 'nuevo'
                 check (status in ('nuevo', 'leido', 'en_reparacion', 'solucionado')),
  owner_note     text check (char_length(owner_note) <= 1000),
  client_hash    text check (char_length(client_hash) <= 64),  -- IP con hash (límite anti-abuso)
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index if not exists field_reports_owner_idx on public.field_reports (owner_id, status, created_at desc);
create index if not exists field_reports_qr_idx    on public.field_reports (qr_id, created_at desc);
create index if not exists field_reports_rate_idx  on public.field_reports (client_hash, created_at desc);

drop trigger if exists field_reports_touch on public.field_reports;
create trigger field_reports_touch before update on public.field_reports
  for each row execute function public.touch_updated_at();

alter table public.field_reports enable row level security;
-- Supabase da permisos de tabla completos por defecto: se quitan y el dueño
-- solo puede cambiar el estado y su nota.
revoke all on public.field_reports from anon, authenticated;
grant select, update (status, owner_note) on public.field_reports to authenticated;
grant all on public.field_reports to service_role;

drop policy if exists "dueño ve sus avisos" on public.field_reports;
create policy "dueño ve sus avisos" on public.field_reports
  for select to authenticated using (owner_id = auth.uid());

drop policy if exists "dueño gestiona sus avisos" on public.field_reports;
create policy "dueño gestiona sus avisos" on public.field_reports
  for update to authenticated
  using (owner_id = auth.uid() and public.account_can_edit(auth.uid()))
  with check (owner_id = auth.uid());

create table if not exists public.leads (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 120),
  company     text check (char_length(company) <= 120),
  email       text not null check (char_length(email) <= 200),
  phone       text check (char_length(phone) <= 40),
  role        text check (char_length(role) <= 80),
  message     text check (char_length(message) <= 2000),
  referrer    text check (char_length(referrer) <= 40),   -- QR desde el que llegó
  status      text not null default 'nuevo' check (status in ('nuevo', 'contactado', 'descartado')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists leads_status_idx on public.leads (status, created_at desc);

drop trigger if exists leads_touch on public.leads;
create trigger leads_touch before update on public.leads
  for each row execute function public.touch_updated_at();

alter table public.leads enable row level security;
revoke all on public.leads from anon, authenticated;
grant all on public.leads to service_role;
