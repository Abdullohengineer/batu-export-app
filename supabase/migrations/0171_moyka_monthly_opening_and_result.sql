-- 0171: Monthly Moyka opening balance + monthly result (Hisobot)
-- See docs/decisions/0262-2026-12-19-moyka-monthly-opening-signed-loss.md
--
-- What changes, for a selected period [p_from, p_to]:
--   * kirim_line_report_bundle_set gains two columns, appended at the end:
--       moyka_opening_kg  -- this serial's Moyka balance at the START of
--                            the period: sends before p_from minus output
--                            before p_from, both scoped to the serial's
--                            active wash cycle (the latest cycle opened on
--                            or before p_to). NULL when there is no such
--                            cycle, or it closed before p_from.
--       moyka_result      -- opening + sent in period - output in period:
--                              - a cycle closed IN the period: the existing
--                                booked loss (loss_range), unchanged;
--                              - a cycle still open at p_to: the signed
--                                result, shown only when <= 0 (0 or surplus,
--                                "zero Moyka remaining"). A positive gap on
--                                an open cycle is material still in Moyka and
--                                stays in the Moykada column, not here;
--                              - otherwise NULL.
--     Output on the finished side excludes 'consumed', 'bekor_qilindi' and
--     'storage_loss' pallets and mint-source pallets. The six Dec-2026
--     'consumed' pallets (PLT-111126-001-02-3 etc.) duplicate the kg of
--     their Dec-10 twins, so counting them would double the output.
--     Every existing column (loss_range, moyka_asof, the range columns...)
--     is returned exactly as before.
--   * report_page_enrich: state_yoqotish now carries moyka_result (was
--     loss_range); state_moyka_opening is appended.
--   * report_totals_impl: state_yoqotish = signed sum of moyka_result.
--     Signature unchanged, so report_totals (the wrapper) is untouched.
--
-- Sign convention is unchanged in SQL: positive = loss, negative = surplus.
-- The UI flips it for display (src/lib/formatLoss.ts).
--
-- Origin filtering (CLAUDE.md): processing aggregate. The serial set comes
-- from report_filtered_rows_v2, which already applies the report's origin
-- rules; this migration adds no new serial source.
--
-- NOT changed: kirim_line_loss_asof / kirim_line_loss_range /
-- client_calibre_split / get_serial_passport_core. Excluding 'consumed'
-- from the passport's finished_returned_total would change the booked loss
-- of older closed serials whose consumed pallets are real output (e.g.
-- 140926-001: 154 -> 3634 kg), so it was held back -- see the decision file.

drop function if exists public.kirim_line_report_bundle_set(text[], date, date);

create function public.kirim_line_report_bundle_set(p_serials text[], p_from date, p_to date)
 returns table(serial text, state_qabul_qilingan numeric, state_omborda_qoldi numeric, state_moykaga_yuborilgan numeric, state_moykada numeric, state_moykadan_chiqgan numeric, state_xom_jonatilgan numeric, state_olib_ketilgan numeric, moyka_asof numeric, moyka_range_to_moyka_kg numeric, moyka_range_from_moyka_kg numeric, calibre_output_k1 numeric, calibre_output_k2 numeric, calibre_output_k3 numeric, calibre_output_k4 numeric, calibre_output_k5 numeric, calibre_output_k6 numeric, calibre_output_k7 numeric, calibre_output_k8 numeric, calibre_output_kn numeric, loss_range numeric, moyka_opening_kg numeric, moyka_result numeric)
 language sql
 stable
as $function$
  with
  target_serials as (
    select distinct s as serial from unnest(p_serials) as s
  ),
  eq as (
    select ts.serial, kirim_line_effective_qty(ts.serial) as v
    from target_serials ts
  ),
  ms_all as materialized (
    select serial, qty_kg, sent_date from moyka_sends where serial = any(p_serials)
  ),
  sent as (
    select ts.serial, coalesce(sum(ms.qty_kg), 0) as v
    from target_serials ts
    left join ms_all ms on ms.serial = ts.serial
    group by ts.serial
  ),
  rezka_sent as (
    select ts.serial, coalesce(sum(r.qty_kg), 0) as v
    from target_serials ts
    left join rezka_sends r on r.serial = ts.serial
    group by ts.serial
  ),
  raw_disp as (
    select ts.serial, coalesce(sum(rd.net_kg), 0) as v
    from target_serials ts
    left join raw_dispatch_lines rd on rd.serial = ts.serial
    group by ts.serial
  ),
  fp_all as materialized (
    select fp.serial, fp.weight_kg, fp.barcode2, fp.received_date, fp.status, c.code
    from finished_pallets fp
    left join calibres c on c.id = fp.calibre_id
    where fp.serial = any(p_serials)
      and fp.status not in ('bekor_qilindi', 'storage_loss')
      and not exists (select 1 from serial_mint_sources sms where sms.source_barcode2 = fp.barcode2)
  ),
  -- Output for the monthly opening/result: additionally drops 'consumed'.
  fp_net as materialized (
    select serial, weight_kg, received_date from fp_all where status <> 'consumed'
  ),
  moyka_out_all as materialized (
    select r.serial, r.qty_kg, r.date_basis
    from report_moyka_output_rows r
    where r.serial = any(p_serials)
      and r.pallet_status not in ('bekor_qilingan', 'saqlashda_yoqolgan')
      and not exists (select 1 from serial_mint_sources sms where sms.source_barcode2 = r.barcode2)
  ),
  cycles_all as materialized (
    select serial, id, cycle_no, opened_at, closed_at,
           lead(opened_at) over (partition by serial order by cycle_no) as next_opened_at
    from wash_cycles where serial = any(p_serials)
  ),
  moyka_out as (
    select ts.serial, coalesce(sum(fp.weight_kg), 0) as v
    from target_serials ts
    left join fp_all fp on fp.serial = ts.serial
    group by ts.serial
  ),
  moykada_per_cycle as (
    select c.serial, coalesce(sum(
      case when c.closed_at is not null then 0
        else greatest(0,
          coalesce((select sum(qty_kg) from ms_all where ms_all.serial = c.serial and sent_date >= c.opened_at::date), 0)
          - coalesce((select sum(weight_kg) from fp_all where fp_all.serial = c.serial and received_date >= c.opened_at::date), 0)
        )
      end
    ), 0) as v
    from cycles_all c
    group by c.serial
  ),
  departed as (
    select ts.serial, coalesce(sum(d.qty_kg), 0) as v
    from target_serials ts
    left join (
      select bp.serial, c.qty_kg
      from fp_all bp
      join chiqim_pallet_consumption c on c.barcode2 = bp.barcode2
      join chiqim_lines cl on cl.id = c.chiqim_line_id
      join chiqim_requests cr on cr.id = cl.request_id
      where chiqim_departed_at(cr.id) is not null
    ) d on d.serial = ts.serial
    group by ts.serial
  ),
  active_cycle as (
    select distinct on (c.serial) c.serial, c.opened_at, c.closed_at
    from cycles_all c
    where (c.opened_at at time zone 'utc')::date <= p_to
    order by c.serial, c.opened_at desc
  ),
  moyka_asof_calc as (
    select ts.serial,
      case
        when ac.opened_at is null then 0
        when ac.closed_at is not null and (ac.closed_at at time zone 'utc')::date <= p_to then 0
        else greatest(0,
          coalesce((select sum(qty_kg) from ms_all where ms_all.serial = ts.serial and sent_date >= ac.opened_at::date and sent_date <= p_to), 0)
          - coalesce((select sum(qty_kg) from moyka_out_all where moyka_out_all.serial = ts.serial and date_basis >= ac.opened_at::date and date_basis <= p_to), 0)
        )
      end as v
    from target_serials ts
    left join active_cycle ac on ac.serial = ts.serial
  ),
  moyka_range_calc as (
    select ts.serial,
      coalesce((select sum(qty_kg) from ms_all where ms_all.serial = ts.serial and sent_date between p_from and p_to), 0) as to_moyka_kg,
      coalesce((select sum(qty_kg) from moyka_out_all where moyka_out_all.serial = ts.serial and date_basis between p_from and p_to), 0) as from_moyka_kg
    from target_serials ts
  ),
  closed_in_range as (
    select * from cycles_all
    where closed_at is not null and (closed_at at time zone 'utc')::date between p_from and p_to
  ),
  loss_range_calc as (
    select ts.serial,
      case when not exists (select 1 from closed_in_range cir where cir.serial = ts.serial) then null
      else (
        select coalesce(sum(
          coalesce((select sum(qty_kg) from ms_all where ms_all.serial = ts.serial and sent_date >= (cir.opened_at at time zone 'utc')::date and sent_date <= (cir.closed_at at time zone 'utc')::date), 0)
          - (select calibre_kg + kn_kg from client_calibre_split(ts.serial, cir.opened_at, case when cir.next_opened_at is null then null else cir.next_opened_at - interval '1 day' end))
        ), 0)
        from closed_in_range cir where cir.serial = ts.serial
      )
      end as v
    from target_serials ts
  ),
  -- Monthly opening + open-cycle result (0171), on the active cycle.
  monthly_calc as (
    select ts.serial,
      ac.opened_at is not null
        and not (ac.closed_at is not null and (ac.closed_at at time zone 'utc')::date < p_from) as has_opening,
      ac.opened_at is not null
        and (ac.closed_at is null or (ac.closed_at at time zone 'utc')::date > p_to) as open_at_end,
      coalesce((select sum(qty_kg) from ms_all where ms_all.serial = ts.serial and sent_date >= ac.opened_at::date and sent_date < p_from), 0)
        - coalesce((select sum(weight_kg) from fp_net where fp_net.serial = ts.serial and received_date >= ac.opened_at::date and received_date < p_from), 0) as opening,
      coalesce((select sum(qty_kg) from ms_all where ms_all.serial = ts.serial and sent_date >= ac.opened_at::date and sent_date <= p_to), 0)
        - coalesce((select sum(weight_kg) from fp_net where fp_net.serial = ts.serial and received_date >= ac.opened_at::date and received_date <= p_to), 0) as through_end
    from target_serials ts
    left join active_cycle ac on ac.serial = ts.serial
  )
  select
    ts.serial,
    eq.v as state_qabul_qilingan,
    greatest(0, eq.v - sent.v - rezka_sent.v - raw_disp.v) as state_omborda_qoldi,
    sent.v as state_moykaga_yuborilgan,
    coalesce(mpc.v, 0) as state_moykada,
    moyka_out.v as state_moykadan_chiqgan,
    raw_disp.v as state_xom_jonatilgan,
    departed.v as state_olib_ketilgan,
    moyka_asof_calc.v as moyka_asof,
    moyka_range_calc.to_moyka_kg as moyka_range_to_moyka_kg,
    moyka_range_calc.from_moyka_kg as moyka_range_from_moyka_kg,
    coalesce((select sum(weight_kg) from fp_all where fp_all.serial = ts.serial and code = '01' and received_date between p_from and p_to), 0) as calibre_output_k1,
    coalesce((select sum(weight_kg) from fp_all where fp_all.serial = ts.serial and code = '02' and received_date between p_from and p_to), 0) as calibre_output_k2,
    coalesce((select sum(weight_kg) from fp_all where fp_all.serial = ts.serial and code = '03' and received_date between p_from and p_to), 0) as calibre_output_k3,
    coalesce((select sum(weight_kg) from fp_all where fp_all.serial = ts.serial and code = '04' and received_date between p_from and p_to), 0) as calibre_output_k4,
    coalesce((select sum(weight_kg) from fp_all where fp_all.serial = ts.serial and code = '05' and received_date between p_from and p_to), 0) as calibre_output_k5,
    coalesce((select sum(weight_kg) from fp_all where fp_all.serial = ts.serial and code = '06' and received_date between p_from and p_to), 0) as calibre_output_k6,
    coalesce((select sum(weight_kg) from fp_all where fp_all.serial = ts.serial and code = '07' and received_date between p_from and p_to), 0) as calibre_output_k7,
    coalesce((select sum(weight_kg) from fp_all where fp_all.serial = ts.serial and code = '08' and received_date between p_from and p_to), 0) as calibre_output_k8,
    coalesce((select sum(weight_kg) from fp_all where fp_all.serial = ts.serial and code = 'KN' and received_date between p_from and p_to), 0) as calibre_output_kn,
    loss_range_calc.v as loss_range,
    case when mc.has_opening then mc.opening end as moyka_opening_kg,
    case
      when loss_range_calc.v is not null then loss_range_calc.v
      when mc.open_at_end and mc.through_end <= 0 then mc.through_end
      else null
    end as moyka_result
  from target_serials ts
  join eq on eq.serial = ts.serial
  join sent on sent.serial = ts.serial
  join rezka_sent on rezka_sent.serial = ts.serial
  join raw_disp on raw_disp.serial = ts.serial
  join moyka_out on moyka_out.serial = ts.serial
  left join moykada_per_cycle mpc on mpc.serial = ts.serial
  join departed on departed.serial = ts.serial
  join moyka_asof_calc on moyka_asof_calc.serial = ts.serial
  join moyka_range_calc on moyka_range_calc.serial = ts.serial
  join loss_range_calc on loss_range_calc.serial = ts.serial
  join monthly_calc mc on mc.serial = ts.serial;
$function$;

grant execute on function public.kirim_line_report_bundle_set(text[], date, date) to anon, authenticated, service_role;

drop function if exists public.report_page_enrich(text[], text[], date, date, text[], uuid, uuid, text, text, text, text, text, integer);

create function public.report_page_enrich(p_serials text[], p_dispatch_keys text[], p_from date, p_to date, p_directions text[], p_type_id uuid, p_calibre_id uuid, p_serial text, p_barcode2 text, p_wash_cycle text, p_lab_verdict text, p_status text, p_partiya_no integer)
 returns table(row_type text, key text, state_qabul_qilingan numeric, state_omborda_qoldi numeric, state_moykaga_yuborilgan numeric, state_moykada numeric, state_moykadan_chiqgan numeric, state_xom_jonatilgan numeric, state_olib_ketilgan numeric, state_k1 numeric, state_k2 numeric, state_k3 numeric, state_k4 numeric, state_k5 numeric, state_k6 numeric, state_k7 numeric, state_k8 numeric, state_kn numeric, state_yoqotish numeric, state_moykaga_yuborilgan_lifetime numeric, state_moykadan_chiqgan_lifetime numeric, dispatch_k1 numeric, dispatch_k2 numeric, dispatch_k3 numeric, dispatch_k4 numeric, dispatch_k5 numeric, dispatch_k6 numeric, dispatch_k7 numeric, dispatch_k8 numeric, dispatch_kn numeric, rezka_manba text, rezka_parents jsonb, state_rezkaga_yuborilgan numeric, state_rezkada numeric, state_moyka_opening numeric)
 language sql
 stable
as $function$
  select 'bundle'::text, b.serial, b.state_qabul_qilingan, b.state_omborda_qoldi,
    b.moyka_range_to_moyka_kg, b.moyka_asof, b.moyka_range_from_moyka_kg,
    b.state_xom_jonatilgan, b.state_olib_ketilgan,
    b.calibre_output_k1, b.calibre_output_k2, b.calibre_output_k3, b.calibre_output_k4,
    b.calibre_output_k5, b.calibre_output_k6, b.calibre_output_k7, b.calibre_output_k8,
    b.calibre_output_kn, b.moyka_result,
    b.state_moykaga_yuborilgan, b.state_moykadan_chiqgan,
    null::numeric, null::numeric, null::numeric, null::numeric, null::numeric,
    null::numeric, null::numeric, null::numeric, null::numeric,
    rz.manba, rz.parents, rz.rezkaga_yuborilgan, rz.rezkada,
    b.moyka_opening_kg
  from kirim_line_report_bundle_set(p_serials, p_from, p_to) b
  left join rezka_serial_state_set(p_serials) rz on rz.serial = b.serial
  where p_serials is not null and array_length(p_serials, 1) is not null
  union all
  select 'dispatch'::text, m.request_id::text,
    null::numeric, null::numeric, null::numeric, null::numeric, null::numeric,
    null::numeric, null::numeric, null::numeric, null::numeric, null::numeric,
    null::numeric, null::numeric, null::numeric, null::numeric, null::numeric,
    null::numeric, null::numeric, null::numeric, null::numeric,
    nullif(coalesce(sum(m.qty_kg) filter (where m.is_match and m.calibre_code = '01'), 0), 0),
    nullif(coalesce(sum(m.qty_kg) filter (where m.is_match and m.calibre_code = '02'), 0), 0),
    nullif(coalesce(sum(m.qty_kg) filter (where m.is_match and m.calibre_code = '03'), 0), 0),
    nullif(coalesce(sum(m.qty_kg) filter (where m.is_match and m.calibre_code = '04'), 0), 0),
    nullif(coalesce(sum(m.qty_kg) filter (where m.is_match and m.calibre_code = '05'), 0), 0),
    nullif(coalesce(sum(m.qty_kg) filter (where m.is_match and m.calibre_code = '06'), 0), 0),
    nullif(coalesce(sum(m.qty_kg) filter (where m.is_match and m.calibre_code = '07'), 0), 0),
    nullif(coalesce(sum(m.qty_kg) filter (where m.is_match and m.calibre_code = '08'), 0), 0),
    nullif(coalesce(sum(m.qty_kg) filter (where m.is_match and m.calibre_code = 'KN'), 0), 0),
    null::text, null::jsonb, null::numeric, null::numeric,
    null::numeric
  from (
    select r.request_id, r.qty_kg, cal.code as calibre_code,
      chiqim_component_is_match(
        'chiqim'::text, r.calibre_id, r.barcode2, r.wash_cycle, r.lab_verdict,
        r.pallet_status, r.serial, r.type_id, r.partiya_no,
        p_directions, p_calibre_id, p_barcode2, p_wash_cycle, p_lab_verdict,
        p_status, p_serial, p_type_id, p_partiya_no
      ) as is_match
    from report_chiqim_rows_v2 r
    left join calibres cal on cal.id = r.calibre_id
    where r.request_id = any (select k::uuid from unnest(coalesce(p_dispatch_keys, '{}'::text[])) k)
      and r.date_basis between p_from and p_to
  ) m
  group by m.request_id;
$function$;

grant execute on function public.report_page_enrich(text[], text[], date, date, text[], uuid, uuid, text, text, text, text, text, integer) to anon, authenticated, service_role;

create or replace function public.report_totals_impl(p_directions text[], p_from date, p_to date, p_owner_id uuid, p_type_id uuid, p_calibre_id uuid, p_serial text, p_barcode2 text, p_plate text, p_driver text, p_wash_cycle text, p_lab_verdict text, p_status text, p_partiya_no integer default null::integer)
 returns table(total_count bigint, total_kg_in numeric, total_kg_out numeric, total_kg_tara_in numeric, total_kg_tara_out numeric, total_declared numeric, total_hisobiy numeric, total_kg_to_moyka numeric, total_kg_from_moyka numeric, state_serial_count bigint, state_qabul_qilingan numeric, state_omborda_qoldi numeric, state_moykaga_yuborilgan numeric, state_moykada numeric, state_moykadan_chiqgan numeric, state_xom_jonatilgan numeric, state_olib_ketilgan numeric, state_k1 numeric, state_k2 numeric, state_k3 numeric, state_k4 numeric, state_k5 numeric, state_k6 numeric, state_k7 numeric, state_k8 numeric, state_kn numeric, state_yoqotish numeric, state_moykaga_yuborilgan_lifetime numeric, state_moykadan_chiqgan_lifetime numeric, total_kg_to_rezka numeric, total_kg_from_rezka numeric, state_rezkaga_yuborilgan numeric, state_rezkada numeric)
 language sql
 stable
as $function$
  with filtered as materialized (
    select *
    from report_filtered_rows_v2(
      p_directions, p_from, p_to, p_owner_id, p_type_id, p_calibre_id,
      p_serial, p_barcode2, p_plate, p_driver, p_wash_cycle, p_lab_verdict, p_status, p_partiya_no
    )
  ),
  movement as (
    select
      count(*) as total_count,
      coalesce(sum(case when kind = 'kirim' or (kind = 'rezka_kirim' and row_key like 'rezka-kirim-%') then qty_kg else 0 end), 0) as total_kg_in,
      coalesce(sum(case when kind in ('chiqim', 'chiqim_raw', 'chiqim_old_kn', 'chiqim_dispatch', 'rezka_chiqim') then qty_kg else 0 end), 0) as total_kg_out,
      coalesce(sum(case when kind = 'kirim' or (kind = 'rezka_kirim' and row_key like 'rezka-kirim-%') then box_mass_kg else 0 end), 0) as total_kg_tara_in,
      coalesce(sum(case when kind = 'chiqim_raw' then box_mass_kg else 0 end), 0) as total_kg_tara_out,
      coalesce(sum(declared_qty), 0) as total_declared,
      coalesce(sum(case when kind = 'kirim' or (kind = 'rezka_kirim' and row_key like 'rezka-kirim-%') then least(qty_kg, declared_qty) else 0 end), 0) as total_hisobiy,
      coalesce(sum(case when kind = 'moyka_send' then qty_kg else 0 end), 0) as total_kg_to_moyka,
      coalesce(sum(case when kind = 'moyka_output' then qty_kg else 0 end), 0) as total_kg_from_moyka,
      coalesce(sum(case when kind = 'rezka_send' then qty_kg else 0 end), 0) as total_kg_to_rezka,
      coalesce(sum(case when kind = 'rezka_output' then qty_kg else 0 end), 0) as total_kg_from_rezka
    from filtered
  ),
  distinct_serials as (
    select distinct serial from filtered where serial is not null
  ),
  bundled as (
    select b.*
    from kirim_line_report_bundle_set((select array_agg(serial) from distinct_serials), p_from, p_to) b
  ),
  rezka_state as (
    select coalesce(sum(rs.rezkaga_yuborilgan), 0) as rezkaga_yuborilgan, coalesce(sum(rs.rezkada), 0) as rezkada
    from rezka_serial_state_set((select array_agg(serial) from distinct_serials)) rs
  ),
  agg as (
    select
      count(*) as state_serial_count,
      coalesce(sum(state_qabul_qilingan), 0) as state_qabul_qilingan,
      coalesce(sum(state_omborda_qoldi), 0) as state_omborda_qoldi,
      coalesce(sum(state_xom_jonatilgan), 0) as state_xom_jonatilgan,
      coalesce(sum(state_olib_ketilgan), 0) as state_olib_ketilgan,
      coalesce(sum(state_moykaga_yuborilgan), 0) as state_moykaga_yuborilgan_lifetime,
      coalesce(sum(state_moykadan_chiqgan), 0) as state_moykadan_chiqgan_lifetime,
      coalesce(sum(moyka_asof), 0) as state_moykada,
      coalesce(sum(moyka_range_to_moyka_kg), 0) as state_moykaga_yuborilgan,
      coalesce(sum(moyka_range_from_moyka_kg), 0) as state_moykadan_chiqgan,
      coalesce(sum(calibre_output_k1), 0) as state_k1,
      coalesce(sum(calibre_output_k2), 0) as state_k2,
      coalesce(sum(calibre_output_k3), 0) as state_k3,
      coalesce(sum(calibre_output_k4), 0) as state_k4,
      coalesce(sum(calibre_output_k5), 0) as state_k5,
      coalesce(sum(calibre_output_k6), 0) as state_k6,
      coalesce(sum(calibre_output_k7), 0) as state_k7,
      coalesce(sum(calibre_output_k8), 0) as state_k8,
      coalesce(sum(calibre_output_kn), 0) as state_kn,
      coalesce(sum(moyka_result), 0) as state_yoqotish
    from bundled
  )
  select
    movement.total_count, movement.total_kg_in, movement.total_kg_out, movement.total_kg_tara_in,
    movement.total_kg_tara_out, movement.total_declared, movement.total_hisobiy,
    movement.total_kg_to_moyka, movement.total_kg_from_moyka,
    agg.state_serial_count, agg.state_qabul_qilingan, agg.state_omborda_qoldi,
    agg.state_moykaga_yuborilgan, agg.state_moykada, agg.state_moykadan_chiqgan,
    agg.state_xom_jonatilgan, agg.state_olib_ketilgan,
    agg.state_k1, agg.state_k2, agg.state_k3, agg.state_k4,
    agg.state_k5, agg.state_k6, agg.state_k7, agg.state_k8,
    agg.state_kn,
    agg.state_yoqotish,
    agg.state_moykaga_yuborilgan_lifetime, agg.state_moykadan_chiqgan_lifetime,
    movement.total_kg_to_rezka, movement.total_kg_from_rezka,
    rezka_state.rezkaga_yuborilgan, rezka_state.rezkada
  from movement, agg, rezka_state;
$function$;
