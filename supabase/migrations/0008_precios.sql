-- Petrus QR — precios editables desde el panel
-- Ejecutar en Supabase → SQL Editor (después de 0007).
--
-- app_settings  configuración general en JSON. 'pricing' = catálogo de
--               precios que se edita en /admin/precios (paquetes, % de cada
--               función, descuento por plazo). Sin fila, la app usa los
--               precios por defecto del código (src/lib/pricing.ts).
-- Solo el servidor (service role) la lee y escribe.

create table if not exists public.app_settings (
  key        text primary key check (char_length(key) <= 60),
  value      jsonb not null,
  updated_at timestamptz not null default now()
);

drop trigger if exists app_settings_touch on public.app_settings;
create trigger app_settings_touch before update on public.app_settings
  for each row execute function public.touch_updated_at();

alter table public.app_settings enable row level security;
revoke all on public.app_settings from anon, authenticated;
grant all on public.app_settings to service_role;
