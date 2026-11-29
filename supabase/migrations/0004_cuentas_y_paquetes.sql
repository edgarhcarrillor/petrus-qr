-- Petrus QR — cuentas de clientes, paquetes y vencimientos
-- Ejecutar completo en Supabase → SQL Editor (después de 0003).
--
-- accounts          una fila por usuario: empresa, paquete (máx. de planos/QR),
--                   funciones incluidas y fecha hasta la que está pagado.
-- account_payments  historial de pagos registrados por el superadmin.
--
-- Fases según días desde paid_until (fecha de Chile):
--   0 o menos  al día
--   1 – 15     gracia: todo sigue igual
--   16 – 30    solo lectura: el panel no deja crear ni editar
--   31 o más   espera: el visor muestra el plano tras 2 min 30 s
-- Las fechas límite viven también en src/lib/billing.ts: si cambian, cambiar ambas.
--
-- El usuario MÁS ANTIGUO de auth.users queda como superadmin (es el tuyo).

-- ─── Tablas ────────────────────────────────────────────────────────────────

create table if not exists public.accounts (
  owner_id             uuid primary key references auth.users(id) on delete cascade,
  company              text not null check (char_length(company) between 1 and 120),
  contact_email        text check (char_length(contact_email) <= 200),
  is_superadmin        boolean not null default false,
  max_qr               integer not null default 1 check (max_qr between 0 and 10000),
  feat_search          boolean not null default true,   -- buscador de marquillas
  feat_logo            boolean not null default true,   -- logo en el centro del QR
  adjust_service       boolean not null default false,  -- Petrus ajusta los planos
  paid_until           date,                            -- null = sin vencimiento
  must_change_password boolean not null default false,
  notes                text check (char_length(notes) <= 2000),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

create table if not exists public.account_payments (
  id          bigint generated always as identity primary key,
  owner_id    uuid not null references public.accounts(owner_id) on delete cascade,
  paid_on     date not null default ((now() at time zone 'America/Santiago')::date),
  months      integer not null check (months between 1 and 120),
  period_from date not null,
  period_to   date not null,
  amount_clp  integer check (amount_clp is null or amount_clp >= 0),
  note        text check (char_length(note) <= 500),
  created_at  timestamptz not null default now()
);

create index if not exists account_payments_owner_idx on public.account_payments (owner_id, created_at desc);

drop trigger if exists accounts_touch on public.accounts;
create trigger accounts_touch before update on public.accounts
  for each row execute function public.touch_updated_at();

-- ─── Permisos ──────────────────────────────────────────────────────────────
-- El cliente solo LEE su propia cuenta y sus pagos. Todo cambio lo hace el
-- servidor con la service role, después de verificar que quien pide es superadmin.

revoke all on public.accounts, public.account_payments from anon;
revoke insert, update, delete on public.accounts, public.account_payments from authenticated;
grant select on public.accounts, public.account_payments to authenticated;
grant all on public.accounts, public.account_payments to service_role;

alter table public.accounts         enable row level security;
alter table public.account_payments enable row level security;

drop policy if exists "cliente ve su cuenta" on public.accounts;
create policy "cliente ve su cuenta" on public.accounts
  for select to authenticated using (owner_id = auth.uid());

drop policy if exists "cliente ve sus pagos" on public.account_payments;
create policy "cliente ve sus pagos" on public.account_payments
  for select to authenticated using (owner_id = auth.uid());

-- ─── ¿Puede editar? (al día o en gracia) ───────────────────────────────────

create or replace function public.account_can_edit(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.accounts a
    where a.owner_id = uid
      and (a.is_superadmin
           or a.paid_until is null
           or (now() at time zone 'America/Santiago')::date - a.paid_until <= 15)
  );
$$;
revoke all on function public.account_can_edit(uuid) from public;
grant execute on function public.account_can_edit(uuid) to authenticated, service_role;

-- ─── Políticas: crear/editar solo con la cuenta habilitada ─────────────────
-- Leer y borrar siguen permitidos siempre.

drop policy if exists "dueño gestiona sus QR" on public.qr_codes;
drop policy if exists "dueño ve sus QR" on public.qr_codes;
drop policy if exists "dueño borra sus QR" on public.qr_codes;
drop policy if exists "dueño crea QR" on public.qr_codes;
drop policy if exists "dueño edita QR" on public.qr_codes;
create policy "dueño ve sus QR" on public.qr_codes
  for select to authenticated using (owner_id = auth.uid());
create policy "dueño borra sus QR" on public.qr_codes
  for delete to authenticated using (owner_id = auth.uid());
create policy "dueño crea QR" on public.qr_codes
  for insert to authenticated
  with check (owner_id = auth.uid() and public.account_can_edit(auth.uid()));
create policy "dueño edita QR" on public.qr_codes
  for update to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid() and public.account_can_edit(auth.uid()));

drop policy if exists "dueño gestiona sus versiones" on public.qr_versions;
drop policy if exists "dueño ve sus versiones" on public.qr_versions;
drop policy if exists "dueño borra sus versiones" on public.qr_versions;
drop policy if exists "dueño crea versiones" on public.qr_versions;
drop policy if exists "dueño edita versiones" on public.qr_versions;
create policy "dueño ve sus versiones" on public.qr_versions
  for select to authenticated using (owner_id = auth.uid());
create policy "dueño borra sus versiones" on public.qr_versions
  for delete to authenticated using (owner_id = auth.uid());
create policy "dueño crea versiones" on public.qr_versions
  for insert to authenticated
  with check (
    owner_id = auth.uid()
    and public.account_can_edit(auth.uid())
    and exists (select 1 from public.qr_codes q where q.id = qr_id and q.owner_id = auth.uid())
  );
create policy "dueño edita versiones" on public.qr_versions
  for update to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid() and public.account_can_edit(auth.uid()));

drop policy if exists "dueño gestiona su configuración" on public.owner_settings;
drop policy if exists "dueño ve su configuración" on public.owner_settings;
drop policy if exists "dueño cambia su configuración" on public.owner_settings;
drop policy if exists "dueño actualiza su configuración" on public.owner_settings;
create policy "dueño ve su configuración" on public.owner_settings
  for select to authenticated using (owner_id = auth.uid());
create policy "dueño cambia su configuración" on public.owner_settings
  for insert to authenticated
  with check (owner_id = auth.uid() and public.account_can_edit(auth.uid()));
create policy "dueño actualiza su configuración" on public.owner_settings
  for update to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid() and public.account_can_edit(auth.uid()));

drop policy if exists "qr-files: dueño sube" on storage.objects;
create policy "qr-files: dueño sube" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'qr-files'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.account_can_edit(auth.uid())
  );

-- ─── Límite de planos (QR) del paquete ─────────────────────────────────────

create or replace function public.enforce_qr_limit() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  a public.accounts;
  n integer;
begin
  select * into a from public.accounts where owner_id = new.owner_id;
  if not found then
    raise exception 'Cuenta sin configurar' using errcode = 'P0001';
  end if;
  if a.is_superadmin then
    return new;
  end if;
  -- Evita que dos altas simultáneas se salten el límite.
  perform pg_advisory_xact_lock(hashtext(new.owner_id::text));
  select count(*) into n from public.qr_codes where owner_id = new.owner_id;
  if n >= a.max_qr then
    raise exception 'Llegaste al límite de tu paquete (% planos)', a.max_qr using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists qr_codes_limit on public.qr_codes;
create trigger qr_codes_limit before insert on public.qr_codes
  for each row execute function public.enforce_qr_limit();

-- ─── Tu cuenta: superadmin, sin vencimiento ni límite ──────────────────────

insert into public.accounts (owner_id, company, contact_email, is_superadmin, max_qr, paid_until)
select id, 'Petrus Tech Group', email, true, 10000, null
from auth.users
order by created_at
limit 1
on conflict (owner_id) do update set is_superadmin = true;
