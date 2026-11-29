/** RUT chileno: limpia, valida el dígito verificador (módulo 11) y formatea 12.345.678-5. */

export function cleanRut(v: string) {
  return v.replace(/[^0-9kK]/g, "").toUpperCase();
}

export function isValidRut(v: string) {
  const r = cleanRut(v);
  if (r.length < 2 || r.length > 9) return false;
  const body = r.slice(0, -1);
  const dv = r.slice(-1);
  if (!/^\d+$/.test(body)) return false;
  let sum = 0;
  let mul = 2;
  for (let i = body.length - 1; i >= 0; i--) {
    sum += Number(body[i]) * mul;
    mul = mul === 7 ? 2 : mul + 1;
  }
  const res = 11 - (sum % 11);
  const expected = res === 11 ? "0" : res === 10 ? "K" : String(res);
  return dv === expected;
}

export function formatRut(v: string) {
  const r = cleanRut(v);
  if (r.length < 2) return r;
  const body = r.slice(0, -1).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${body}-${r.slice(-1)}`;
}
