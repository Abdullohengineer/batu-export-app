import type { ReportRow, SerialState } from '../../lib/reportQuery'
import { REZKA_DIRECTION_LABEL, rezkaManbaText, rezkadaText } from '../../lib/rezkaReportLabels'
import { RezkaRowDetail } from './RezkaRowDetail'
import type { ReportColumnDef } from '../../lib/reportColumns'
import { KirimRowDetail } from './KirimRowDetail'
import { ChiqimDispatchRowDetail } from './ChiqimDispatchRowDetail'
import { MoykaSendRowDetail } from './MoykaSendRowDetail'
import { MoykaOutputRowDetail } from './MoykaOutputRowDetail'
import { formatDate } from '../../lib/formatDate'
import { formatLossKg, lossToneClass } from '../../lib/formatLoss'
import { PartiyaBadge } from '../../components/ui/PartiyaBadge'
import { FuraBadge } from '../../components/ui/FuraBadge'

const td = 'px-3 py-2 align-top'

// Serial-state column cell (2026-08-15) — blank, not zero, when `state` is
// null (chiqim_old_kn — genuinely inapplicable, see reportQuery.ts).
function StateCell({ value }: { value: number | null | undefined }) {
  return (
    <span className="whitespace-nowrap tabular-nums text-slate-700 dark:text-slate-300">
      {value != null ? `${value.toLocaleString()} kg` : '—'}
    </span>
  )
}

// §3.2.4 result row — desktop rework (Menejer/Rahbar are PC-only surfaces;
// see ReportResultsTable.tsx's own header comment for why a real <table>
// replaces the phone-oriented card+expand this screen shipped with first).
// Row expand reuses the SAME behaviour and the SAME detail components
// (KirimRowDetail/ChiqimRowDetail) as before — only the trigger moved, from
// a card's header button to this row's own expand button.
//
// Column picker (2026-08-15): `visibleColumns` (already filtered + ordered
// by ReportResultsTable, from the shared registry in reportColumns.ts)
// drives which <td>s render, in what order — cellContent below is the one
// place each column's value/formatting is defined, replacing what used to
// be a fixed sequence of <td>s hardcoded independently of the header.
export function ReportTableRow({
  row,
  visibleColumns,
  expanded,
  onToggle,
  ownerName,
  typeName,
  calibreLabel,
  onOpenPassport,
  onOpenChiqimRequest,
  truckType,
  kirimTruckType,
}: {
  row: ReportRow
  visibleColumns: ReportColumnDef[]
  expanded: boolean
  onToggle: () => void
  ownerName: (id: string) => string
  typeName: (id: string) => string
  calibreLabel: (id: string) => string
  onOpenPassport: (serial: string) => void
  onOpenChiqimRequest: (requestId: string) => void
  // CHIQIM truck type resolver (2026-08-30) — see useChiqimTruckTypes.ts.
  truckType: (requestId: string) => string
  // KIRIM truck type resolver (SPEC.md "KIRIM fura") — see useKirimTruckTypes.ts.
  kirimTruckType: (orderId: string) => string
}) {
  const qty = row.kind === 'kirim' ? row.effectiveQtyKg : row.weightKg
  // Blank, not zero, wherever a figure doesn't exist for this row kind —
  // a zero would silently drag the totals-strip sum down and read as a
  // real measurement (2026-08-15, matching the existing Tara/boxMassKg
  // convention below, extended to the two new volume columns and the two
  // measurement columns).
  // Rezka (2026-09-28): only the Tashqi Rezka kirim row carries a declared
  // figure (it IS a truck arrival); every other Rezka row is blank here.
  const rezka = 'rezka' in row ? row : null
  const declared = row.kind === 'kirim' ? row.declaredQty : rezka?.isTashqiKirim ? rezka.declaredQty : null
  const hisobiy =
    row.kind === 'kirim' ? row.hisobiyKg : rezka?.isTashqiKirim && rezka.declaredQty !== null ? Math.min(rezka.weightKg, rezka.declaredQty) : null
  const moisture = row.kind === 'kirim' ? row.kirimMoisturePct : row.kind === 'moyka_output' ? row.moisturePct : null
  const so2 = row.kind === 'kirim' ? row.kirimSo2MgKg : row.kind === 'moyka_output' ? row.so2MgKg : null
  // Serial-state columns (2026-08-15) — every row shows its PARENT SERIAL's
  // own standing breakdown, blank (not zero) when genuinely inapplicable
  // (chiqim_dispatch has no single serial — see reportQuery.ts's
  // ChiqimDispatchReportRow).
  const state: SerialState | null = row.state

  function cellContent(key: string): React.ReactNode {
    switch (key) {
      case 'direction':
        return (
          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            {rezka
              ? REZKA_DIRECTION_LABEL[rezka.kind]
              : row.kind === 'kirim'
              ? 'KIRIM'
              : row.kind === 'moyka_send'
                ? 'MOYKAGA'
                : row.kind === 'moyka_output'
                  ? 'MOYKADAN'
                  : 'CHIQIM'}
          </span>
        )
      case 'date':
        return <span className="whitespace-nowrap text-slate-700 dark:text-slate-300">{formatDate(row.dateBasis)}</span>
      case 'serial':
        return (
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap font-mono text-slate-900 dark:text-slate-100">
            {row.kind === 'chiqim_dispatch' ? '—' : row.serial}
            {row.kind !== 'chiqim_dispatch' && <PartiyaBadge partiyaNo={row.partiyaNo} typeName={typeName(row.typeId)} />}
          </span>
        )
      case 'partiya':
        return row.kind === 'chiqim_dispatch' ? (
          <span className="text-slate-400">—</span>
        ) : (
          <PartiyaBadge partiyaNo={row.partiyaNo} typeName={typeName(row.typeId)} />
        )
      case 'owner':
        return <span className="whitespace-nowrap text-slate-700 dark:text-slate-300">{ownerName(row.ownerId)}</span>
      case 'type':
        // A dispatch can combine pallets/raw/old-KN across several product
        // types — no single value to show at this grain, see the expand
        // panel for the per-component breakdown.
        return (
          <span className="whitespace-nowrap text-slate-700 dark:text-slate-300">
            {row.kind === 'chiqim_dispatch' ? '—' : typeName(row.typeId)}
          </span>
        )
      case 'calibre':
        // Neither moyka_output (a serial can produce several calibres) nor
        // chiqim_dispatch (a truck can carry several) has a single value —
        // see MoykaOutputRowDetail/ChiqimDispatchRowDetail for the
        // per-pallet breakdown. A Rezka output/chiqim row has one calibre
        // by construction (Standard) -- shown; Rezka kirim/send are raw.
        return (
          <span className="whitespace-nowrap text-slate-700 dark:text-slate-300">
            {rezka?.calibreId ? calibreLabel(rezka.calibreId) : '—'}
          </span>
        )
      case 'barcode2':
        // Same reasoning as 'calibre' above.
        return <span className="whitespace-nowrap font-mono text-slate-900 dark:text-slate-100">{rezka?.barcode2 || '—'}</span>
      case 'manba':
        return <span className="text-slate-700 dark:text-slate-300">{rezka ? rezkaManbaText(rezka) : '—'}</span>
      case 'rezkaga_yuborilgan':
        return <StateCell value={rezka?.rezka.rezkagaYuborilgan} />
      case 'rezkada':
        return (
          <span className="whitespace-nowrap tabular-nums text-slate-700 dark:text-slate-300">
            {rezka ? rezkadaText(rezka.rezka.rezkada) : '—'}
          </span>
        )
      case 'rezkadan_chiqgan':
        // The bundle's lifetime Moykadan chiqgan IS the Rezka output for a
        // Rezka serial (non-void pallets of that serial) -- see reportColumns.ts.
        return <StateCell value={rezka ? rezka.state.moykadanChiqganLifetime : null} />
      case 'netto':
        return (
          <span className="whitespace-nowrap tabular-nums font-medium text-slate-900 dark:text-slate-100">
            {row.kind === 'kirim' && row.provisional ? 'tarozi kutilmoqda' : `${qty.toLocaleString()} kg`}
          </span>
        )
      case 'declared':
        return (
          <span className="whitespace-nowrap tabular-nums text-slate-700 dark:text-slate-300">
            {declared !== null ? `${declared.toLocaleString()} kg` : '—'}
          </span>
        )
      case 'hisobiy':
        return (
          <span className="whitespace-nowrap tabular-nums text-slate-700 dark:text-slate-300">
            {hisobiy !== null ? `${hisobiy.toLocaleString()} kg` : '—'}
          </span>
        )
      case 'tara':
        return (
          <span className="whitespace-nowrap tabular-nums text-slate-700 dark:text-slate-300">
            {row.boxMassKg !== null ? `${row.boxMassKg.toLocaleString()} kg` : '—'}
          </span>
        )
      case 'plate':
        // Fura badge sits with the truck, not the quantity: a fura's row
        // carries no gate net anywhere on this table (there is none), so the
        // marker belongs where the truck is identified.
        //
        // Restricted to chiqim_dispatch, whose `plate` IS the dispatch
        // truck (it's a rolled-up dispatch line now, see reportQuery.ts).
        // moyka_output also carries a requestId, but it is that pallet's
        // LATEST dispatch, not this row's own event (the row renders
        // plate: null for exactly that reason) — badging it would attach a
        // truck fact to a production row.
        return (
          <span className="inline-flex items-center gap-1 whitespace-nowrap text-slate-700 dark:text-slate-300">
            {row.plate || '—'}
            {row.kind === 'chiqim_dispatch' && row.requestId ? <FuraBadge truckType={truckType(row.requestId)} /> : null}
            {row.kind === 'kirim' ? <FuraBadge truckType={kirimTruckType(row.orderId)} /> : null}
          </span>
        )
      case 'driver':
        return <span className="whitespace-nowrap text-slate-700 dark:text-slate-300">{row.driver || '—'}</span>
      case 'moisture':
        return (
          <span className="whitespace-nowrap tabular-nums text-slate-700 dark:text-slate-300">
            {moisture !== null ? `${moisture}%` : '—'}
          </span>
        )
      case 'so2':
        return (
          <span className="whitespace-nowrap tabular-nums text-slate-700 dark:text-slate-300">
            {so2 !== null ? so2.toLocaleString() : '—'}
          </span>
        )
      case 'status':
        return (
          <span className="whitespace-nowrap">
            {row.kind === 'kirim' ? (
              <>
                {row.provisionalVarianceFlag && (
                  <span className="font-medium text-red-600 dark:text-red-400" role="alert">
                    Diqqat: tarozi farqi
                  </span>
                )}
                {!row.provisionalVarianceFlag && !row.provisional && row.truckVarianceDiffKg !== null && Math.abs(row.truckVarianceDiffKg) > 0 && (
                  <span className="text-amber-700 dark:text-amber-400">
                    {row.truckVarianceDiffKg >= 0 ? '+' : ''}
                    {row.truckVarianceDiffKg.toLocaleString()} kg farq
                  </span>
                )}
                {!row.provisionalVarianceFlag && (row.provisional || row.truckVarianceDiffKg === null || row.truckVarianceDiffKg === 0) && (
                  <span className="text-slate-400">—</span>
                )}
              </>
            ) : row.kind === 'moyka_send' ? (
              <span className="text-slate-400">Moykaga</span>
            ) : row.kind === 'rezka_chiqim' ? (
              <span className="text-slate-700 dark:text-slate-300">Jo'natilgan</span>
            ) : (
              // moyka_output (per-serial aggregate, mixed statuses possible)
              // and chiqim_dispatch (components can carry mixed statuses,
              // see ChiqimDispatchRowDetail for the breakdown) both have no
              // single status to show — "received"/dispatched kg already
              // reflects the relevant exclusion set on each.
              <span className="text-slate-400">—</span>
            )}
          </span>
        )
      case 'qabul_qilingan':
        return <StateCell value={state?.qabulQilingan} />
      case 'omborda_qoldi':
        return <StateCell value={state?.ombordaQoldi} />
      case 'moyka_opening':
        return <StateCell value={state?.moykaOpening} />
      case 'moykaga_yuborilgan':
        return <StateCell value={state?.moykagaYuborilgan} />
      case 'moykada':
        return <StateCell value={state?.moykada} />
      case 'moykadan_chiqgan':
        return <StateCell value={state?.moykadanChiqgan} />
      case 'moykaga_yuborilgan_jami':
        return <StateCell value={state?.moykagaYuborilganLifetime} />
      case 'moykadan_chiqgan_jami':
        return <StateCell value={state?.moykadanChiqganLifetime} />
      case 'xom_jonatilgan':
        return <StateCell value={state?.xomJonatilgan} />
      case 'olib_ketilgan':
        return <StateCell value={state?.olibKetilgan} />
      // Yo'qotish renders through formatLossKg, not StateCell: the value is
      // signed (a surplus is real and must read "+50 kg", not "-50 kg"), and
      // its null means "not booked yet — the serial is still in the wash",
      // which StateCell's own "—" for "no serial at all" happens to match.
      case 'yoqotish':
        return (
          <span className={`whitespace-nowrap tabular-nums ${lossToneClass(state?.yoqotish) || 'text-slate-700 dark:text-slate-300'}`}>
            {state?.yoqotish != null ? formatLossKg(state.yoqotish) : '—'}
          </span>
        )
      case 'k1':
        return <StateCell value={state?.k1} />
      case 'k2':
        return <StateCell value={state?.k2} />
      case 'k3':
        return <StateCell value={state?.k3} />
      case 'k4':
        return <StateCell value={state?.k4} />
      case 'k5':
        return <StateCell value={state?.k5} />
      case 'k6':
        return <StateCell value={state?.k6} />
      case 'k7':
        return <StateCell value={state?.k7} />
      case 'k8':
        return <StateCell value={state?.k8} />
      case 'kn':
        return <StateCell value={state?.kn} />
      // Dispatch-grain kalibr breakdown (2026-09-15) — chiqim_dispatch only,
      // see reportColumns.ts's own comment for why these are separate from
      // k1-kn above rather than reusing them.
      case 'dispatch_k1':
        return <StateCell value={row.kind === 'chiqim_dispatch' ? row.dispatchK1 : null} />
      case 'dispatch_k2':
        return <StateCell value={row.kind === 'chiqim_dispatch' ? row.dispatchK2 : null} />
      case 'dispatch_k3':
        return <StateCell value={row.kind === 'chiqim_dispatch' ? row.dispatchK3 : null} />
      case 'dispatch_k4':
        return <StateCell value={row.kind === 'chiqim_dispatch' ? row.dispatchK4 : null} />
      case 'dispatch_k5':
        return <StateCell value={row.kind === 'chiqim_dispatch' ? row.dispatchK5 : null} />
      case 'dispatch_k6':
        return <StateCell value={row.kind === 'chiqim_dispatch' ? row.dispatchK6 : null} />
      case 'dispatch_k7':
        return <StateCell value={row.kind === 'chiqim_dispatch' ? row.dispatchK7 : null} />
      case 'dispatch_k8':
        return <StateCell value={row.kind === 'chiqim_dispatch' ? row.dispatchK8 : null} />
      case 'dispatch_kn':
        return <StateCell value={row.kind === 'chiqim_dispatch' ? row.dispatchKn : null} />
      default:
        return null
    }
  }

  return (
    <>
      <tr
        onClick={onToggle}
        className="cursor-pointer border-b border-slate-200 text-sm hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800/60"
      >
        {visibleColumns.map((col) => (
          <td key={col.key} className={col.align === 'right' ? `${td} text-right` : td}>
            {cellContent(col.key)}
          </td>
        ))}
        <td className={`${td} text-right`}>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onToggle()
            }}
            aria-expanded={expanded}
            aria-label={expanded ? 'Yopish' : 'Batafsil'}
            className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            {expanded ? '▲' : '▼'}
          </button>
        </td>
      </tr>
      {expanded && (
        <tr className="border-b border-slate-200 dark:border-slate-700">
          <td colSpan={visibleColumns.length + 1} className="bg-slate-50 px-3 py-3 dark:bg-slate-900/40">
            {'rezka' in row ? (
              <RezkaRowDetail row={row} onOpenPassport={onOpenPassport} />
            ) : row.kind === 'kirim' ? (
              <KirimRowDetail row={row} onOpenPassport={onOpenPassport} />
            ) : row.kind === 'moyka_send' ? (
              <MoykaSendRowDetail row={row} onOpenPassport={onOpenPassport} />
            ) : row.kind === 'moyka_output' ? (
              <MoykaOutputRowDetail row={row} typeName={typeName} onOpenPassport={onOpenPassport} />
            ) : (
              <ChiqimDispatchRowDetail
                row={row}
                typeName={typeName}
                calibreLabel={calibreLabel}
                onOpenPassport={onOpenPassport}
                onOpenChiqimRequest={onOpenChiqimRequest}
              />
            )}
          </td>
        </tr>
      )}
    </>
  )
}
