-- Petrus QR — datos de contacto y facturación de cada cuenta
-- Ejecutar en Supabase → SQL Editor (después de 0004; no depende de 0005).
--
-- El cliente los edita en «Mi cuenta» (el servidor guarda solo estos campos,
-- con la service role). El superadmin los ve en la ficha de la cuenta.
-- billing_type: 'empresa' (factura: razón social, RUT, giro, dirección)
--               'persona' (boleta: nombre y RUT opcional).

alter table public.accounts
  add column if not exists contact_name    text check (char_length(contact_name) <= 120),
  add column if not exists contact_phone   text check (char_length(contact_phone) <= 40),
  add column if not exists billing_type    text not null default 'empresa' check (billing_type in ('empresa', 'persona')),
  add column if not exists billing_name    text check (char_length(billing_name) <= 160),
  add column if not exists billing_rut     text check (char_length(billing_rut) <= 12),
  add column if not exists billing_giro    text check (char_length(billing_giro) <= 160),
  add column if not exists billing_address text check (char_length(billing_address) <= 200),
  add column if not exists billing_comuna  text check (char_length(billing_comuna) <= 80),
  add column if not exists billing_city    text check (char_length(billing_city) <= 80),
  add column if not exists billing_email   text check (char_length(billing_email) <= 200);
