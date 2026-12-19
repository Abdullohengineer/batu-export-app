import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { usePersistentState } from '../../lib/FilterState'
import { useSearchTrigger } from '../../lib/useSearchTrigger'
import { SearchTrigger, StaleResults } from '../../components/ui/SearchTrigger'
import { queryKeys } from '../../lib/queryClient'
import { useProductTypes } from '../../lib/useProductTypes'
import { FilterField } from '../../components/report/ReportFilterBar'
import { StatusNote } from '../../components/ui/StatusNote'
import {
  PRODUCTION_CALIBRE_CODES,
  calibreKgByCode,
  defaultClientProductionFilters,
  fetchClientProductionLedger,
  type ClientProductionFilters,
  type ClientProductionLedger,
} from '../../lib/clientProductionLedger'
import { downloadClientProductionLedgerExcel } from '../../lib/clientProductionLedgerExport'
import { todayInTashkent, firstOfMonthInTashkent } from '../../lib/dateRange'
import { formatDate } from '../../lib/formatDate'
import { formatLossKg, lossToneClass } from '../../lib/formatLoss'
import { PartiyaBadge } from '../../components/ui/PartiyaBadge'
import { useSerialPartiyaMoisture } from '../../lib/useSerialPartiyaMoisture'

// Производство sub-tab (NEW, CLAUDE.md task "Rebuild the client portal..."
// Part B.4) — per-serial calendar view of pack output within the filter
// period. A serial with zero output in the period is simply absent from
// `rows` (the RPC only returns serials with output) rather than hidden
// client-side, matching the task's own "hidden" instruction exactly.
//
// All 9 calibre columns (K1-K8 + Кондитерка) always render, in fixed
// order -- PRODUCTION_CALIBRE_CODES, corrected 2026-09-19 from a 6-code
// subset that permanently excluded K5/K7/K8 (see that constant's own
// comment). A calibre with no data for a given serial/period renders "—",
// never a hidden column.

const pillClass =
  'rounded-full border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'

function kg(v: number): string {
  return `${Math.round(v).toLocaleString()} кг`
}

// Влажность прихода / после мойки (2026-11-20): latest KIRIM / CHIQIM lab
// reading per serial (useSerialPartiyaMoisture); '—' when not tested yet.
function pct(v: number | null | undefined): string {
  return v == null ? '—' : `${v}%`
}

const COLUMN_LABEL: Record<(typeof PRODUCTION_CALIBRE_CODES)[number], string> = {
  '01': 'K1',
  '02': 'K2',
  '03': 'K3',
  '04': 'K4',
  '05': 'K5',
  '06': 'K6',
  '07': 'K7',
  '08': 'K8',
  KN: 'Кондитерка',
}

function TotalsBlock({ totals }: { totals: ClientProductionLedger['totals'] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md border border-sky-200 bg-sky-50 px-4 py-2 text-sm dark:border-sky-900 dark:bg-sky-950">
      <span className="text-slate-700 dark:text-slate-300">
        Приход нетто: <span className="font-medium text-slate-900 dark:text-slate-100">{kg(totals.nettoKg)}</span>
      </span>
      <span className="text-slate-700 dark:text-slate-300">
        Отправлено на мойку: <span className="font-medium text-slate-900 dark:text-slate-100">{kg(totals.moykagaYuborilganKg)}</span>
      </span>
      <span className="text-slate-700 dark:text-slate-300">
        В мойке: <span className="font-medium text-slate-900 dark:text-slate-100">{kg(totals.moykadaKg)}</span>
      </span>
      <span className="text-slate-700 dark:text-slate-300">
        Остаток сырья: <span className="font-medium text-slate-900 dark:text-slate-100">{kg(totals.ostatokSyryaKg)}</span>
      </span>
      <span className="text-slate-700 dark:text-slate-300">
        Всего произведено: <span className="font-medium text-slate-900 dark:text-slate-100">{kg(totals.totalKg)}</span>
      </span>
      {totals.byCalibre.map((c) => (
        <span key={c.calibreId} className="text-slate-700 dark:text-slate-300">
          {c.label}: <span className="font-medium text-slate-900 dark:text-slate-100">{kg(c.kg)}</span>
        </span>
      ))}
      <span className="text-slate-700 dark:text-slate-300">
        Потеря (-) / Излишек (+): <span className={`font-medium ${lossToneClass(totals.poteryaKg) || 'text-slate-900 dark:text-slate-100'}`}>{formatLossKg(totals.poteryaKg, 'кг')}</span>
      </span>
    </div>
  )
}

export function ClientProizvodstvoTab() {
  // 2026-09-21 (Phase 2 step 1) -- productTypesError is surfaced below
  // alongside the ledger's own error. Before this, a failed product_types
  // fetch was invisible: useProductTypes silently returned `[]` and every
  // row's typeName(id) rendered '—' as if that were the real data (the
  // confirmed cause of the "pererabotano renders without product type"
  // report) — now it shows a banner instead.
  const { productTypes, error: productTypesError } = useProductTypes(true)
  const defaultRange = { from: firstOfMonthInTashkent(), to: todayInTashkent() }
  const [filters, setFilters] = usePersistentState<ClientProductionFilters>(
    'clientHisobot.proizvodstvo.filters',
    defaultClientProductionFilters(defaultRange.from, defaultRange.to),
  )
  const [exporting, setExporting] = useState(false)

  // 2026-09-19 (Phase 1B): same treatment as ClientRashodTab — debounced
  // filters and a cached, cancellable query instead of an unguarded
  // useEffect that re-fired on every filter change.
  // 2026-09-22 (docs/decisions/0218): the 300ms debounce is replaced by an
  // explicit Поиск. Debounce only delayed WHEN a request fired; it never
  // stopped one that had already fired from running to completion on the
  // database after the browser moved on, which is what filled the connection
  // pool. `filters` is now the draft; `search.applied` is what runs.
  const search = useSearchTrigger(filters)
  const filterKey = JSON.stringify([search.applied, search.reloadToken])
  const {
    data: ledger = null,
    isPending: loading,
    error: queryError,
  } = useQuery({
    queryKey: queryKeys.clientProductionLedger(filterKey),
    queryFn: ({ signal }) => fetchClientProductionLedger(search.applied, signal),
  })
  const error = queryError ? (queryError.message ?? 'Ошибка загрузки') : productTypesError
  const moisture = useSerialPartiyaMoisture(ledger?.rows.map((r) => r.serial) ?? [])

  function typeName(id: string): string {
    return productTypes.find((t) => t.id === id)?.name ?? '—'
  }

  async function handleExport() {
    if (!ledger) return
    setExporting(true)
    try {
      await downloadClientProductionLedgerExcel(ledger, typeName, moisture)
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="space-y-4">
      <div
        className="flex flex-wrap items-center gap-2"
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            search.search()
          }
        }}
      >
        <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">Период</span>
        <button type="button" onClick={() => setFilters((f) => ({ ...f, from: todayInTashkent(), to: todayInTashkent() }))} className={pillClass}>
          Сегодня
        </button>
        <button type="button" onClick={() => setFilters((f) => ({ ...f, from: firstOfMonthInTashkent(), to: todayInTashkent() }))} className={pillClass}>
          Этот месяц
        </button>
        <label className="flex items-center gap-1 text-sm text-slate-500 dark:text-slate-400">
          <input
            type="date"
            value={filters.from}
            onChange={(e) => setFilters((f) => ({ ...f, from: e.target.value }))}
            className={pillClass}
          />
          —
          <input type="date" value={filters.to} onChange={(e) => setFilters((f) => ({ ...f, to: e.target.value }))} className={pillClass} />
        </label>

        <FilterField
          label="Вид сырья"
          allLabel="Все"
          options={productTypes.map((t) => ({ value: t.id, label: t.name }))}
          selected={filters.typeId ? [filters.typeId] : []}
          onChange={(vals) => setFilters((f) => ({ ...f, typeId: vals[0] ?? '' }))}
          multi={false}
          compact
        />

        <button
          type="button"
          onClick={handleExport}
          disabled={!ledger || exporting}
          className="ml-auto rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-sm font-medium text-emerald-700 hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
        >
          {exporting ? 'Экспорт…' : 'Скачать Excel'}
        </button>
      </div>

      {error && <StatusNote tone="problem">{error}</StatusNote>}
      <SearchTrigger isDirty={search.isDirty} loading={loading} onSearch={search.search} lang="ru" />
      <StaleResults stale={search.isDirty}>
      {loading && <p className="text-sm text-slate-400">Загрузка…</p>}

      {!loading && !error && ledger && <TotalsBlock totals={ledger.totals} />}

      {!loading && !error && ledger && (
        <div className="overflow-x-auto rounded-md border border-slate-200 dark:border-slate-700">
          <table className="w-full min-w-[1800px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
                <th className="px-3 py-2">Серия</th>
                <th className="px-3 py-2">Партия</th>
                <th className="px-3 py-2">Вид сырья</th>
                <th className="px-3 py-2">Дата прихода</th>
                <th className="px-3 py-2 text-right">По накладной</th>
                <th className="px-3 py-2 text-right">Приход нетто</th>
                <th className="px-3 py-2 text-right">Влажность прихода</th>
                <th className="px-3 py-2 text-right">Отправлено на мойку</th>
                <th className="px-3 py-2 text-right">В мойке</th>
                <th className="px-3 py-2 text-right">Остаток сырья</th>
                <th className="px-3 py-2 text-right">Всего произведено (кг)</th>
                <th className="px-3 py-2 text-right">Влажность после мойки</th>
                {PRODUCTION_CALIBRE_CODES.map((code) => (
                  <th key={code} className="px-3 py-2 text-right">
                    {COLUMN_LABEL[code]}
                  </th>
                ))}
                <th className="px-3 py-2 text-right">Потеря (-) / Излишек (+)</th>
              </tr>
            </thead>
            <tbody>
              {ledger.rows.length === 0 && (
                <tr>
                  <td colSpan={11 + PRODUCTION_CALIBRE_CODES.length} className="px-3 py-6 text-center text-slate-400">
                    Ничего не найдено
                  </td>
                </tr>
              )}
              {ledger.rows.map((row) => (
                <tr key={row.serial} className="border-b border-slate-100 dark:border-slate-800">
                  <td className="px-3 py-2 whitespace-nowrap">{row.serial}</td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <PartiyaBadge partiyaNo={row.partiyaNo} typeName={typeName(row.typeId)} />
                  </td>
                  <td className="px-3 py-2">{typeName(row.typeId)}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{formatDate(row.kirimDate)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{kg(row.nakladnoyKg)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{kg(row.nettoKg)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{pct(moisture.get(row.serial)?.kirimMoisturePct)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{kg(row.moykagaYuborilganKg)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{kg(row.moykadaKg)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{kg(row.ostatokSyryaKg)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{kg(row.totalKg)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{pct(moisture.get(row.serial)?.chiqimMoisturePct)}</td>
                  {PRODUCTION_CALIBRE_CODES.map((code) => {
                    const v = calibreKgByCode(row.calibres, code)
                    return (
                      <td key={code} className="px-3 py-2 text-right tabular-nums">
                        {v > 0 ? Math.round(v).toLocaleString() : '—'}
                      </td>
                    )
                  })}
                  <td className={`px-3 py-2 text-right tabular-nums ${lossToneClass(row.poteryaKg)}`}>
                    {row.poteryaKg != null ? formatLossKg(row.poteryaKg, 'кг') : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      </StaleResults>
    </div>
  )
}
