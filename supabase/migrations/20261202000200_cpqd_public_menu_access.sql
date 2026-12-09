-- Published menus are public, including to authenticated restaurant administrators.
-- Keep access read-only; write operations remain server-side in the Edge Functions.
drop policy if exists cardapios_restaurant_read_own on public.cardapios;
