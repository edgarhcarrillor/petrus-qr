-- Petrus QR — la administración pasa al correo de la empresa
-- Ejecutar en Supabase → SQL Editor (después de 0004).
--
-- ANTES de ejecutar:
--   1. El usuario contacto@sammyglobal.cl debe existir. Si no existe, créalo desde
--      /admin/cuentas/nueva (con tu usuario actual, que aún es superadmin).
--   2. Ese usuario NO debe tener QR (la administración no tiene planos propios).
--      Si los tiene (ej. de pruebas), entra con él y bórralos antes.
--
-- Qué hace:
--   - contacto@sammyglobal.cl queda como superadmin: sin vencimiento, sin QR.
--   - El superadmin anterior (tu usuario personal) queda como cliente normal
--     con planos ilimitados y sin vencimiento. Sus QR no cambian.

do $$
declare
  admin_id uuid;
  n integer;
begin
  select id into admin_id from auth.users where lower(email) = 'contacto@sammyglobal.cl';
  if admin_id is null then
    raise exception 'Primero crea el usuario contacto@sammyglobal.cl desde /admin/cuentas/nueva';
  end if;

  select count(*) into n from public.qr_codes where owner_id = admin_id;
  if n > 0 then
    raise exception 'contacto@sammyglobal.cl tiene % QR. Entra con ese usuario y bórralos antes.', n;
  end if;

  -- Superadmin(s) anteriores → clientes ilimitados.
  update public.accounts
     set is_superadmin = false, max_qr = 10000, paid_until = null
   where is_superadmin and owner_id <> admin_id;

  -- Cuenta de la empresa → superadmin.
  insert into public.accounts (owner_id, company, contact_email, is_superadmin, max_qr, paid_until)
  values (admin_id, 'Sammy Global SpA', 'contacto@sammyglobal.cl', true, 0, null)
  on conflict (owner_id) do update
     set is_superadmin = true, max_qr = 0, paid_until = null,
         contact_email = 'contacto@sammyglobal.cl';

  -- Pagos de prueba que pudiera tener esa cuenta no cuentan como ingresos.
  delete from public.account_payments where owner_id = admin_id;
end $$;

-- Verificación: debe salir una sola fila con is_superadmin = true.
select a.company, u.email, a.is_superadmin, a.max_qr, a.paid_until
from public.accounts a join auth.users u on u.id = a.owner_id
order by a.is_superadmin desc, a.created_at;
