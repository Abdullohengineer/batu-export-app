# 0263 — Rahbar dashboard: daily production chart (2026-12-27)

## Request
Add a combined chart, "Kunlik ishlab chiqarish dinamikasi", to the main
(Rahbar) dashboard, between the KPI tiles and the "Olib ketilgan tayyor
mahsulot" section. It shows green bars for cumulative production since the
period start and a blue line for daily production, with a hover/tap tooltip
(Jami / Kunlik) and a period total in the header. It must use real data,
include zero days, follow the existing period filter, and leave the KPI tiles
and calibre section unchanged.

## What "production" means here
Production is finished output: pallets received from Moyka, by
`received_date`. This is the dashboard ledger's own `finished.producedKg`
rule:
- `received_date` falls in the period;
- `origin != 'opening_stock'`;
- scope, voided, storage-loss and mint-source exclusions all come from the
  ledger's `pallet_base`.

Using the same rule keeps the header total equal to the ledger figure for
every period and scope.

## Schema surprise
`rahbar_dashboard_ledger` already returns a `chart` array, but it holds
arrivals, Moyka sends and returns, not production. It also switches to
7-day buckets for periods longer than 31 days, and nothing in the app
renders it any more. It was left unchanged.

## Migration 0173
- **What it adds:** one CTE and one JSON key, `dailyProduced`, to
  `rahbar_dashboard_ledger_rls`. The key holds one `{date, kg}` row per
  calendar day from `p_from` to `p_to`, with kg = 0 on days with no output.
  The rows are built from the ledger's own `pallets` CTE with the
  `finished_produced_total` filter.
- **How it's applied:** the migration patches the function in place and
  fails unless each insertion point is found exactly once. The `_staff` and
  public wrappers just call `_rls`, so they are not changed. Running it
  again does nothing.
- **Origin filtering (CLAUDE.md):** this is a processing aggregate, so it
  uses `origin != 'opening_stock'`, the rule `finished_produced_total`
  already applies.

### Dry run (rolled-back transaction)
In every case the daily rows add up exactly to `producedKg`:

| Scope | Period | Days | Sum = producedKg | Zero days |
|---|---|---|---|---|
| yangi | Dec 1–27 | 27 | 105,790 | 4 |
| hammasi | Dec 1–27 | 27 | 105,790 | 4 |
| eski | Dec 1–27 | 27 | 0 | 27 |
| yangi | Nov | 30 | 76,430 | 16 |
| hammasi | Jul 15–Dec 27 | 166 | 438,490 | 81 |

## Frontend
- **`src/lib/dailyProduction.ts`** holds the pure helpers, with unit tests:
  - a daily series that fills missing days with 0 and keeps a running total
    (a zero day stays flat, with no interpolation);
  - Uzbek day labels ("15-avg");
  - y-axis ticks (0, 25k, 50k…);
  - adaptive x-label spacing (multiples of 5 when space is tight).
- **`src/components/rahbar/DailyProductionChart.tsx`** draws the chart in
  plain SVG; the app has no chart library, and this follows `MonthBars`.
  - One kg axis: bars use a 4px rounded top on the baseline, the line is
    2px with straight segments (real values, no smoothing), and markers are
    8px with a surface ring.
  - One full-height hit column per day, so hover works on the whole day and
    tapping works on touch.
  - The tooltip is clamped inside the card and has a pointer toward the
    selected day.
  - Below 16px per day the plot scrolls sideways inside the card instead of
    squeezing; the page itself never scrolls horizontally.
  - A screen-reader table mirrors the chart. A period with no production
    shows "Bu davrda ishlab chiqarish qayd etilmagan".
- **Colours**, checked with the dataviz validator:
  - light: #43B581 / #3185F6. The green is below 3:1 against white, so the
    tooltip and table carry the values;
  - dark: #34A874 / #5B9CF5, all checks pass.
- **`RahbarHome`** places the chart after the hero tiles.
  - Header label per period: "Bu oy jami", "O'tgan oy jami", "Boshidan
    jami", "Davr jami".
  - It follows the Zaxira scope and is hidden under Rezka, because the
    ledger has no Rezka section.
  - It reads the range from `ledger.period`, so the days and rows always
    match, even while a new period is loading.

## Not done / flagged
- **Type filter:** the chart follows Zaxira scope and Davr, but not the
  Turlar type filter, which lives in the section below the chart. The KPI
  tiles don't follow it either.
- **Client Панель:** the client dashboard reuses the same tiles but doesn't
  get the chart; that wasn't requested.
- **Duplicate pallets:** the six duplicate 'consumed' pallets (0262) are in
  `producedKg`, and therefore in this chart, on their original November
  dates. December, the current month, is not affected.

## Applied live (2026-12-27)
Migration 0173 was applied with the owner's approval and re-checked through
`rahbar_dashboard_ledger`. The daily rows still add up exactly to
`producedKg`:

| Period | Days | Total |
|---|---|---|
| Dec, yangi | 27 | 105,790 |
| Dec, hammasi | 27 | 105,790 |
| Nov, yangi | 30 | 76,430 |
| Boshidan | 166 | 438,490 |

The whole ledger call takes about 220 ms for Bu oy and about 200 ms for
Boshidan.
