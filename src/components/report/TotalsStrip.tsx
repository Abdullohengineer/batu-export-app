import type { DirectionGroup, ReportTotals } from '../../lib/reportQuery'
import { REPORT_COLUMNS } from '../../lib/reportColumns'
import { formatLossKg, lossToneClass } from '../../lib/formatLoss'
import { toneStyles } from '../../components/ui/tokens'

function kg(v: number) {
  return `${Math.round(v).toLocaleString()} kg`
}

interface TotalChip {
  label: string
  value: number
  signed?: boolean
  // `loss` and `signed` are two different sign conventions, never both on
  // one chip: `signed` prefixes '+' on a positive Neto (a plain signed
  // number), while `loss` routes through formatLoss.ts, where a real loss
  // renders bare and a SURPLUS gets the '+'. Using `signed` on a loss
  // figure would print "+1,432 kg" for 1,432 kg of product lost.
  loss?: boolean
  // Rezkada (2026-09-28): positive = still in Rezka, negative = the open
  // cycle already returned more than was sent -- shown as "Ortiqcha +X kg".
  rezkada?: boolean
}

// One entry per "volume" column key (src/lib/reportColumns.ts) — every
// VISIBLE volume column contributes whatever chips it maps to here,
// automatically (2026-08-15, see HisobotTab.tsx's visibleColumnKeys). This
// is the "general rule, not per-column wiring" the task asked for: the
// loop below is generic over whichever volume columns are visible: it's
// only each column's own chip SHAPE that's declared once, here, not
// re-wired per caller.
//
// Netto and Tara keep their existing, deliberately-split multi-chip
// shapes (in/out/net, in/out) rather than collapsing to one number each —
// undoing that split would silently sum unrelated figures again (KIRIM
// tara vs. raw-dispatch tara share a column name but aren't the same
// thing; kirim vs. chiqim volume are opposite directions, not one pile).
// E'lon qilingan and Hisobiy need no such split: declared_qty is a
// KIRIM-only concept (null on every chiqim/chiqim_raw/chiqim_old_kn row),
// so there is no "out" side to separate against.
//
// MOVEMENT_COLUMN_CHIPS (2026-08-15) — the row's own kg, summed across
// ROWS. Moyka rows deliberately excluded from Netto's own Kirim/Chiqim/
// Neto split (internal movement, never left the factory — approved
// explicitly, see DECISIONS.md); moykaga_yuborilgan/moykadan_chiqgan get
// their OWN movement chips instead, labelled "(davrda)" to stay distinct
// from their same-named state-group twin below — two numbers under one
// name is a support call waiting to happen, per explicit instruction.
const MOVEMENT_COLUMN_CHIPS: Record<string, (t: ReportTotals) => TotalChip[]> = {
  netto: (t) => [
    { label: 'Kirim', value: t.kgIn },
    { label: 'Chiqim', value: t.kgOut },
    { label: 'Neto', value: t.net, signed: true },
  ],
  declared: (t) => [{ label: "E'lon qilingan", value: t.totalDeclared }],
  hisobiy: (t) => [{ label: 'Hisobiy', value: t.totalHisobiy }],
  tara: (t) => [
    { label: 'Tara (kirim)', value: t.taraIn },
    { label: 'Tara (chiqim)', value: t.taraOut },
  ],
  moykaga_yuborilgan: (t) => [{ label: 'Moykaga yuborilgan (davrda)', value: t.totalToMoyka }],
  moykadan_chiqgan: (t) => [{ label: 'Moykadan chiqgan (davrda)', value: t.totalFromMoyka }],
}

// STATE_COLUMN_CHIPS (2026-08-15) — summed once per DISTINCT serial in the
// filtered set (never per row — "the trap"). qabul_qilingan/omborda_qoldi/
// xom_jonatilgan/olib_ketilgan are genuinely as-of-now stock, correctly
// dateless — see DECISIONS.md "Hisobot: Moyka rows, direction split,
// serial-state columns".
//
// 2026-09-14 (see docs/decisions/0185-...-hisobot-row-column-model-
// correction-ii.md): re-applies 97f5444 — moykaga_yuborilgan/
// moykadan_chiqgan/k1-kn's plain columns are RANGE-SCOPED again (an
// intervening decision, 0184, had wrongly reverted this to lifetime on a
// misread of intent). K1-K8/KN get their state chip back here — safe now
// that range-scoping makes them additive across stacked periods, and there
// is no movement-chip counterpart for kalibr output to collide with (it
// isn't a report_rows `kind`). The plain moyka pair's OWN state chip stays
// OUT of this map deliberately — confirmed live it would be either exactly
// redundant with the existing "(davrda)" movement chip, or (under a
// KIRIM-only filter) a real but coincidental, misleading number unrelated
// to why those serials are even in the report. Their two "(jami)" LIFETIME
// twins below (moykaga_yuborilgan_jami/moykadan_chiqgan_jami — separate
// column keys, separate chips, default-hidden) are the reconciliation
// figures, not a second view of the same metric.
//
// 2026-09-14 (later same day, see docs/decisions/0186-...-moykada-yoqotish-
// period-scoping.md): moykada is now AS-OF-PERIOD-END (kirim_line_moyka_
// asof), not as-of-now — same chip, same "Moykada" label, just a different
// point in time under the hood; see reportColumns.ts for why summing it
// once per distinct serial is still the right basis. yoqotish's chip is
// RESTORED (was removed, 'none') now that its column is period-attributed
// (kirim_line_loss_range) instead of lifetime — confirmed additive: a
// serial's loss is recognized in exactly one period and blank everywhere
// else, so per-period sums and a combined-range sum agree by construction.
const STATE_COLUMN_CHIPS: Record<string, (t: ReportTotals) => TotalChip[]> = {
  qabul_qilingan: (t) => [{ label: 'Qabul qilingan', value: t.stateQabulQilingan }],
  omborda_qoldi: (t) => [{ label: 'Omborda qoldi', value: t.stateOmbordaQoldi }],
  moykaga_yuborilgan_jami: (t) => [{ label: 'Moykaga yuborilgan (jami)', value: t.stateMoykagaYuborilganLifetime }],
  moykada: (t) => [{ label: 'Moykada', value: t.stateMoykada }],
  moykadan_chiqgan_jami: (t) => [{ label: 'Moykadan chiqgan (jami)', value: t.stateMoykadanChiqganLifetime }],
  xom_jonatilgan: (t) => [{ label: "Xom holda jo'natilgan", value: t.stateXomJonatilgan }],
  olib_ketilgan: (t) => [{ label: 'Olib ketilgan', value: t.stateOlibKetilgan }],
  // Yo'qotish (2026-08-31, restored 2026-09-14) -- BOOKED loss only: a
  // serial still in the wash, or closed in a different period than the one
  // being viewed, contributes nothing (blank/null, not zero), so this chip
  // and the Moykada chip never double-count the same kilograms.
  // 2026-12-19 (decision 0262): the signed monthly result -- booked loss of
  // cycles closed in the period plus the 0/surplus result of open cycles
  // with nothing left in Moyka. Summed signed in SQL, formatted once.
  yoqotish: (t) => [{ label: "Yo'qotish (-) / Ortiqcha (+)", value: t.stateYoqotish, loss: true }],
  // Output-by-kalibr (2026-08-29) -- each column its own chip, same group;
  // KN deliberately its own entry, never folded into the K1-K8 sums.
  k1: (t) => [{ label: 'K1', value: t.stateK1 }],
  k2: (t) => [{ label: 'K2', value: t.stateK2 }],
  k3: (t) => [{ label: 'K3', value: t.stateK3 }],
  k4: (t) => [{ label: 'K4', value: t.stateK4 }],
  k5: (t) => [{ label: 'K5', value: t.stateK5 }],
  k6: (t) => [{ label: 'K6', value: t.stateK6 }],
  k7: (t) => [{ label: 'K7', value: t.stateK7 }],
  k8: (t) => [{ label: 'K8', value: t.stateK8 }],
  kn: (t) => [{ label: 'KN', value: t.stateKn }],
  // Rezka (2026-09-28) -- lifetime per distinct serial, like the Moyka
  // "(jami)" twins. For a Rezka serial the bundle's lifetime Moykadan
  // chiqgan IS its Rezka output (the Rezka group only ever holds Rezka
  // serials), so that sum is reused, not recomputed.
  rezkaga_yuborilgan: (t) => [{ label: 'Rezkaga yuborilgan (jami)', value: t.stateRezkagaYuborilgan }],
  rezkada: (t) => [{ label: 'Rezkada', value: t.stateRezkada, rezkada: true }],
  rezkadan_chiqgan: (t) => [{ label: 'Rezkadan chiqgan (jami)', value: t.stateMoykadanChiqganLifetime }],
}

// Rezka movement chips (2026-09-28): the period row sums of the Rezkaga
// yuborildi / Rezkadan chiqdi rows, "(davrda)" like the Moyka pair. Not tied
// to a column (the Rezka columns are lifetime state), shown whenever the
// Rezka group is active. Tashqi Rezka kirim and Rezka chiqim are already in
// Netto's Kirim/Chiqim; an Ichki mint is not (report_totals).
function rezkaMovementChips(t: ReportTotals): TotalChip[] {
  return [
    { label: 'Rezkaga yuborilgan (davrda)', value: t.totalToRezka },
    { label: 'Rezkadan chiqgan (davrda)', value: t.totalFromRezka },
  ]
}

function ChipGroup({ title, chips }: { title: string; chips: TotalChip[] }) {
  if (chips.length === 0) return null
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <span className={`text-xs font-semibold uppercase tracking-wide ${toneStyles.info.text}`}>{title}</span>
      {chips.map((chip) => (
        <span key={chip.label} className="text-slate-700 dark:text-slate-300">
          {chip.label}:{' '}
          <span className="font-medium text-slate-900 dark:text-slate-100">
            {chip.loss ? (
              <span className={lossToneClass(chip.value)}>{formatLossKg(chip.value)}</span>
            ) : chip.rezkada && chip.value < 0 ? (
              `Ortiqcha +${kg(-chip.value)}`
            ) : (
              <>
                {chip.signed && chip.value >= 0 ? '+' : ''}
                {kg(chip.value)}
              </>
            )}
          </span>
        </span>
      ))}
    </div>
  )
}

// §3.2.4 🔒 "Filtered-totals strip... recalculates against the active
// filter... sticky while scrolling" (§2.11 filtered-totals global rule).
//
// Two labelled groups (2026-08-15) — "the trap" this design exists to
// avoid: a serial-state column summed naively down the visible rows would
// count that serial once per row it appears on. Movement totals (row sums)
// and state totals (distinct-serial sums) are computed differently in SQL
// (report_totals) and rendered as two clearly separate, separately
// labelled groups here — never merged into one unlabelled "Jami," which
// would look plausible and be wrong.
export function TotalsStrip({
  totals,
  dateBasisText,
  visibleColumnKeys,
  group = 'oddiy',
}: {
  totals: ReportTotals
  dateBasisText: string
  visibleColumnKeys: Set<string>
  group?: DirectionGroup
}) {
  const visibleVolumeColumns = REPORT_COLUMNS.filter((c) => c.kind === 'volume' && visibleColumnKeys.has(c.key))

  // 2026-09-15 build-fix follow-up: dropped the dead `|| c.totalBasis ===
  // 'both'` clauses from both filters below. `ReportColumnTotalBasis` (see
  // reportColumns.ts) has been 'movement' | 'state' | 'none' since before
  // this file's own PR#144 -- 'both' was never a reachable value here, just
  // an un-pruned OR-clause `tsc -b` correctly flags as an impossible
  // comparison. No column has ever set totalBasis: 'both', so removing it
  // changes no chip's membership -- confirmed by grepping reportColumns.ts.
  const movementChips = visibleVolumeColumns
    .filter((c) => (c.totalBasis ?? 'movement') === 'movement')
    .flatMap((c) => MOVEMENT_COLUMN_CHIPS[c.key]?.(totals) ?? [])
    .concat(group === 'rezka' ? rezkaMovementChips(totals) : [])

  const stateColumns = visibleVolumeColumns.filter((c) => c.totalBasis === 'state')
  const stateChips = stateColumns.flatMap((c) => STATE_COLUMN_CHIPS[c.key]?.(totals) ?? [])

  return (
    <div
      className={`sticky top-0 z-10 flex flex-col gap-1.5 rounded-md border px-4 py-2 text-sm backdrop-blur ${toneStyles.info.border} ${toneStyles.info.bg}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1.5">
        <div className="flex flex-col gap-1.5">
          <ChipGroup title="Harakatlar bo'yicha" chips={movementChips} />
          {stateChips.length > 0 && (
            <ChipGroup title={`Seriyalar bo'yicha (${totals.stateSerialCount} ta seriya)`} chips={stateChips} />
          )}
        </div>
        <span className="text-xs text-slate-400">{dateBasisText}</span>
      </div>
    </div>
  )
}
