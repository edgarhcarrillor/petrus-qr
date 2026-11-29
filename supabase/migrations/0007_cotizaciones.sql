-- Petrus QR — paquetes con plazo, cotizaciones y cuentas pendientes de pago
-- Ejecutar en Supabase → SQL Editor (después de 0004 y 0006).
--
-- accounts
--   status         'pendiente' (creada, esperando el pago: no puede entrar ni editar)
--                  'activa'
--   feat_feedback  retroalimentación de terreno (avisos de técnicos)
--   term_months    plazo contratado: 1, 12, 36 o 60 meses
--   discount_pct   descuento del plazo (0, 15, 20, 25); se aplica también a lo
--                  que se contrate a mitad de periodo (prorrateo)
-- quote_requests   solicitudes: 'nueva' (cotización desde /cotizar) o
--                  'ampliacion' (un cliente contrata una función o más planos).
--                  Guardan los precios del momento: si cambian, lo ofrecido no cambia.
-- qr_codes.client_label  cliente / instalación (para integradoras)

alter table public.accounts
  add column if not exists status        text not null default 'activa' check (status in ('pendiente', 'activa')),
  add column if not exists feat_feedback boolean not null default false,
  add column if not exists term_months   integer not null default 12 check (term_months in (1, 12, 36, 60)),
  add column if not exists discount_pct  integer not null default 15 check (discount_pct between 0 and 90);

-- Una cuenta pendiente de pago no edita nada.
create or replace function public.account_can_edit(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.accounts a
    where a.owner_id = uid
      and a.status = 'activa'
      and (a.is_superadmin
           or a.paid_until is null
           or (now() at time zone 'America/Santiago')::date - a.paid_until <= 15)
  );
$$;

create table if not exists public.quote_requests (
  id              uuid primary key default gen_random_uuid(),
  kind            text not null check (kind in ('nueva', 'ampliacion')),
  status          text not null default 'pendiente'
                  check (status in ('pendiente', 'cuenta_creada', 'activada', 'descartada')),
  owner_id        uuid references public.accounts(owner_id) on delete cascade, -- ampliación: quién pide
  -- Lo pedido
  max_qr          integer not null check (max_qr between 1 and 10000),
  feat_logo       boolean not null default false,
  feat_search     boolean not null default false,
  feat_feedback   boolean not null default false,
  adjust_service  boolean not null default false,
  term_months     integer not null check (term_months in (1, 12, 36, 60)),
  discount_pct    integer not null default 0,
  monthly_clp     integer not null check (monthly_clp >= 0),  -- precio de lista mensual
  total_clp       integer not null check (total_clp >= 0),    -- a pagar (neto)
  months_charged  integer,                                     -- ampliación: meses prorrateados
  summary         text not null check (char_length(summary) <= 500),
  -- Datos del interesado (cotización nueva)
  company         text check (char_length(company) <= 120),
  contact_name    text check (char_length(contact_name) <= 120),
  email           text check (char_length(email) <= 200),
  phone           text check (char_length(phone) <= 40),
  billing_type    text check (billing_type in ('empresa', 'persona')),
  billing_rut     text check (char_length(billing_rut) <= 12),
  message         text check (char_length(message) <= 2000),
  referrer        text check (char_length(referrer) <= 40),   -- QR desde el que llegó (?ref=)
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists quote_requests_status_idx on public.quote_requests (status, created_at desc);
create index if not exists quote_requests_owner_idx  on public.quote_requests (owner_id, created_at desc);

drop trigger if exists quote_requests_touch on public.quote_requests;
create trigger quote_requests_touch before update on public.quote_requests
  for each row execute function public.touch_updated_at();

-- Solo el servidor (service role) escribe y lee todo. El cliente ve sus ampliaciones.
alter table public.quote_requests enable row level security;
revoke all on public.quote_requests from anon;
revoke insert, update, delete on public.quote_requests from authenticated;
grant select on public.quote_requests to authenticated;
grant all on public.quote_requests to service_role;

drop policy if exists "cliente ve sus solicitudes" on public.quote_requests;
create policy "cliente ve sus solicitudes" on public.quote_requests
  for select to authenticated using (owner_id = auth.uid());

alter table public.qr_codes
  add column if not exists client_label text check (char_length(client_label) <= 80);
