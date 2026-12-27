-- 0173: rahbar_dashboard_ledger -- per-day production series
-- See docs/decisions/0263-2026-12-27-daily-production-chart.md
--
-- Adds one key to the ledger's JSON, `dailyProduced`: one row per calendar
-- day from p_from to p_to, {date, kg}, where kg is the finished output
-- received that day. Days with no output are present with kg = 0.
--
-- It reuses the ledger's own `pallets` CTE and the exact filter of
-- finished_produced_total (received_date in the period, origin !=
-- 'opening_stock'), so sum(dailyProduced.kg) = finished.producedKg for every
-- period and scope. Scope ('yangi'/'eski'/'hammasi'), voided, storage-loss
-- and mint-source exclusions all come from pallet_base, unchanged.
--
-- Origin filtering (CLAUDE.md): processing aggregate -> origin !=
-- 'opening_stock', the same rule finished_produced_total already applies.
--
-- Nothing else in the function changes: the patch inserts one CTE and one
-- JSON key, and fails unless each insertion point is found exactly once.
-- rahbar_dashboard_ledger and _staff are thin wrappers around _rls and are
-- not touched.

do $migration$
declare
  v_def text;
  v_cte_marker constant text := 'raw_identity_residual as (';
  v_json_marker constant text := '''period'', jsonb_build_object(';
  v_cte constant text := E'daily_produced as (\n'
    || E'  select gs::date as day, coalesce(pr.kg, 0) as kg\n'
    || E'  from generate_series(p_from, p_to, interval ''1 day'') gs\n'
    || E'  left join (\n'
    || E'    select received_date, sum(weight_kg) as kg from pallets\n'
    || E'    where received_date between p_from and p_to and origin != ''opening_stock''\n'
    || E'    group by received_date\n'
    || E'  ) pr on pr.received_date = gs::date\n'
    || E'),\n';
  v_json constant text := E'''dailyProduced'', (select coalesce(jsonb_agg(jsonb_build_object(''date'', day, ''kg'', kg) order by day), ''[]''::jsonb) from daily_produced),\n  ';
begin
  v_def := pg_get_functiondef('public.rahbar_dashboard_ledger_rls(date,date,text)'::regprocedure);
  if position('daily_produced as (' in v_def) > 0 then
    raise notice '0173: already applied';
    return;
  end if;
  if (length(v_def) - length(replace(v_def, v_cte_marker, ''))) / length(v_cte_marker) <> 1 then
    raise exception '0173: CTE insertion point not found exactly once';
  end if;
  if (length(v_def) - length(replace(v_def, v_json_marker, ''))) / length(v_json_marker) <> 1 then
    raise exception '0173: JSON insertion point not found exactly once';
  end if;
  v_def := replace(v_def, v_cte_marker, v_cte || v_cte_marker);
  v_def := replace(v_def, v_json_marker, v_json || v_json_marker);
  execute v_def;
end
$migration$;
