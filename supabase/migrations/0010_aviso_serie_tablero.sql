-- Petrus QR — número de serie del tablero en los avisos de terreno.
-- Ejecutar en Supabase → SQL Editor (después de 0009).

alter table public.field_reports
  add column if not exists board_serial text check (char_length(board_serial) <= 60);
