-- 0172: Passport -- exclude the six duplicate 'consumed' pallets
-- See docs/decisions/0262-2026-12-19-moyka-monthly-opening-signed-loss.md
--
-- Six 'consumed' pallets carry the same kg as a Dec-10 twin of the same
-- serial and calibre, so the passport's returned total counted that kg twice.
-- The owner asked for the narrow fix: exclude exactly these six, and leave
-- every other consumed pallet (the older KN ones are real output) counted.
--
-- The six are listed in a table, not hard-coded in the functions, so the
-- list is visible and auditable. Writes happen by migration only.
--
-- Both passport functions carry the same finished_returned_total block:
-- get_serial_passport_rls (what the app calls, via get_serial_passport /
-- get_serial_passport_staff) and get_serial_passport_core. Each is patched
-- in place by replacing that one block; the DO block fails if the block is
-- not found exactly once, so nothing else in the functions changes.
--
-- NOT changed: kirim_line_loss_asof / client_calibre_split (booked loss of
-- closed cycles). See the decision file's note on what happens when these
-- six serials close.

create table if not exists public.passport_duplicate_pallets (
  barcode2 text primary key references public.finished_pallets(barcode2),
  twin_barcode2 text not null references public.finished_pallets(barcode2),
  note text not null,
  created_at timestamptz not null default now()
);

alter table public.passport_duplicate_pallets enable row level security;

drop policy if exists read_all on public.passport_duplicate_pallets;
create policy read_all on public.passport_duplicate_pallets
  for select to authenticated using (true);

insert into public.passport_duplicate_pallets (barcode2, twin_barcode2, note) values
  ('PLT-111126-001-02-3', 'PLT-111126-001-02-2', 'Consumed duplicate of the Dec-10 twin (400 kg)'),
  ('PLT-181126-002-02-3', 'PLT-181126-002-02-1', 'Consumed duplicate of the Dec-10 twin (600 kg)'),
  ('PLT-211126-001-02-3', 'PLT-211126-001-02-1', 'Consumed duplicate of the Dec-10 twin (180 kg)'),
  ('PLT-211126-002-02-3', 'PLT-211126-002-02-1', 'Consumed duplicate of the Dec-10 twin (190 kg)'),
  ('PLT-211126-003-02-4', 'PLT-211126-003-02-1', 'Consumed duplicate of the Dec-10 twin (200 kg)'),
  ('PLT-291026-002-02-2', 'PLT-291026-002-02-1', 'Consumed duplicate of the Dec-10 twin (170 kg)')
on conflict (barcode2) do nothing;

do $migration$
declare
  v_fn text;
  v_def text;
  v_old constant text := E'finished_returned_total as (\n  select coalesce(sum(weight_kg), 0) as kg from finished_pallets\n  where serial = p_serial and status <> ''bekor_qilindi''\n)';
  v_new constant text := E'finished_returned_total as (\n  select coalesce(sum(weight_kg), 0) as kg from finished_pallets\n  where serial = p_serial and status <> ''bekor_qilindi''\n    and barcode2 not in (select pdp.barcode2 from passport_duplicate_pallets pdp)\n)';
begin
  foreach v_fn in array array['public.get_serial_passport_rls(text)', 'public.get_serial_passport_core(text)'] loop
    v_def := pg_get_functiondef(v_fn::regprocedure);
    if (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old) <> 1 then
      raise exception '0172: finished_returned_total block not found exactly once in %', v_fn;
    end if;
    execute replace(v_def, v_old, v_new);
  end loop;
end
$migration$;
