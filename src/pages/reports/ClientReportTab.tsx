import { useState, type ReactNode } from 'react'
import { usePersistentState } from '../../lib/FilterState'
import { useOwners } from '../../lib/useOwners'
import { useProductTypes } from '../../lib/useProductTypes'
import { useCalibres } from '../../lib/useCalibres'
import { useClientReport } from '../../lib/useClientReport'
import { defaultDateRange } from '../../lib/dateRange'
import { CLIENT_REPORT_LABELS, type ReportLocale } from '../../lib/clientReportLabels'
import { downloadClientReportExcel } from '../../lib/clientReportExport'
import { SerialPassportModal } from './SerialPassportModal'
import { FuraBadge } from '../../components/ui/FuraBadge'
import { GatePhoto } from '../../components/GatePhoto'
import { ErrorBoundary } from '../../components/ErrorBoundary'
import { formatDate } from '../../lib/formatDate'
import { formatLossKg, formatLossPct, lossToneClass } from '../../lib/formatLoss'
import { Button } from '../../components/ui/Button'
import { StatusNote } from '../../components/ui/StatusNote'
import { PartiyaBadge } from '../../components/ui/PartiyaBadge'

const th = 'px-3 py-2 text-left text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400'
const td = 'px-3 py-2 align-top text-sm'

function BalanceLine({ label, value, bold, indent }: { label: string; value: number | string | ReactNode; bold?: boolean; indent?: boolean }) {
  return (
    <div className={`flex items-center justify-between py-1 ${indent ? 'pl-6 text-slate-500 dark:text-slate-400' : ''} ${bold ? 'font-semibold text-slate-900 dark:text-slate-100' : 'text-slate-700 dark:text-slate-300'}`}>
      <span>{label}</span>
      <span className="tabular-nums">{typeof value === 'number' ? `${Math.round(value).toLocaleString()} kg` : value}</span>
    </div>
  )
}

// §3.2.7 Mijoz hisoboti (client report) -- the external-facing balance
// document: opening -> movements -> closing, per client, per period, per
// product. No filter bar in the §3.2.2 sense -- just client + period, since
// this is a generated document, not a browsable history. Mounted at
// /menejer/mijoz-hisoboti and /rahbar/mijoz-hisoboti, same read-only-for-
// Rahbar shape as every other §3.2 saved view.
export function ClientReportTab() {
  const initial = defaultDateRange(30)
  // §3.3: includeInactive=true throughout -- the owner select must still be
  // able to generate a report for a deactivated client, and typeName/
  // calibreLabel must resolve every historical line, not just active ones.
  const { owners, error: ownersError } = useOwners(true)
  const { productTypes, error: productTypesError } = useProductTypes(true)
  const { calibres, error: calibresError } = useCalibres(true)

  // Client + period + language are the whole filter bar here, so all four
  // persist across a tab switch (§3.2.7 has no other browsable state). ownerId
  // is owner-scoped and the store is cleared on sign-out (FilterState.tsx), so
  // it cannot leak one user's client selection into the next session.
  const [ownerId, setOwnerId] = usePersistentState('clientReport.ownerId', '')
  const [from, setFrom] = usePersistentState('clientReport.from', initial.from)
  const [to, setTo] = usePersistentState('clientReport.to', initial.to)
  const [locale, setLocale] = usePersistentState<ReportLocale>('clientReport.locale', 'uz')
  const [detailOpen, setDetailOpen] = useState(false)
  const [rawDetailOpen, setRawDetailOpen] = useState(false)
  const [oldKnDetailOpen, setOldKnDetailOpen] = useState(false)
  const [passportSerial, setPassportSerial] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)

  const { report, loading, error: reportError } = useClientReport(ownerId || null, from, to)
  // 2026-09-21 (Phase 2 step 1) -- folded in alongside reportError, same
  // reasoning as HisobotTab.tsx's own comment: a failed owners/
  // productTypes/calibres fetch used to silently render '—'/raw-id labels.
  const error = reportError ?? productTypesError ?? ownersError ?? calibresError
  const t = CLIENT_REPORT_LABELS[locale]

  function typeName(id: string) {
    return productTypes.find((p) => p.id === id)?.name ?? id
  }
  function calibreLabel(id: string) {
    return calibres.find((c) => c.id === id)?.label ?? id
  }

  async function handleExport() {
    if (!report) return
    setExporting(true)
    try {
      await downloadClientReportExcel(report, locale, { typeName, calibreLabel })
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 rounded-md border border-slate-200 p-3 dark:border-slate-700">
        <select
          value={ownerId}
          onChange={(e) => setOwnerId(e.target.value)}
          className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
        >
          <option value="">{t.selectClient}</option>
          {owners.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-1 text-sm text-slate-500 dark:text-slate-400">
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
          />
          —
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
          />
        </label>
        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => setLocale('uz')}
            className={`rounded-full border px-3 py-1.5 text-sm font-medium ${locale === 'uz' ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900' : 'border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-300'}`}
          >
            O'zbekcha
          </button>
          <button
            type="button"
            onClick={() => setLocale('ru')}
            className={`rounded-full border px-3 py-1.5 text-sm font-medium ${locale === 'ru' ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900' : 'border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-300'}`}
          >
            Русский
          </button>
          <Button variant="success" size="md" onClick={handleExport} disabled={!report || exporting}>
            {exporting ? '…' : `↓ ${t.exportExcel}`}
          </Button>
        </div>
      </div>

      {!ownerId ? (
        <p className="text-sm text-slate-400">{t.selectClient}</p>
      ) : loading ? (
        <p className="text-sm text-slate-400">{t.loading}</p>
      ) : error ? (
        <StatusNote tone="problem">{error}</StatusNote>
      ) : !report ? (
        <p className="text-sm text-slate-400">{t.noData}</p>
      ) : (
        <div className="space-y-6">
          <div className="rounded-md border border-slate-200 p-4 dark:border-slate-700">
            <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">{t.title} — {report.owner.name}</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {t.period}: {report.period.from} — {report.period.to}
            </p>
            <p className="mt-2 text-xs text-slate-400">{t.weightBasis}</p>
            <p className="text-xs text-slate-400">{t.dateBasisRaw}</p>
            <p className="text-xs text-slate-400">{t.dateBasisFinished}</p>
          </div>

          {/* RAW balance */}
          <div className="rounded-md border border-slate-200 p-4 dark:border-slate-700">
            <h2 className="mb-2 font-semibold text-slate-900 dark:text-slate-100">{t.rawSection}</h2>
            <BalanceLine label={t.openingBalance} value={report.raw.openingKg} />
            <BalanceLine label={`+ ${t.received}`} value={report.raw.receivedKg} />
            <BalanceLine label={`- ${t.sentToMoyka}`} value={report.raw.sentToMoykaKg} />
            <BalanceLine label={`- ${t.rawDispatched}`} value={report.raw.rawDispatchedKg} />
            <div className="my-1 border-t border-slate-200 dark:border-slate-700" />
            <BalanceLine label={`= ${t.closingBalance}`} value={report.raw.closingKg} bold />
            <BalanceLine label={t.moykada} value={report.raw.moykadaKg} bold />

            <div className="mt-3 border-t border-dashed border-slate-200 pt-2 dark:border-slate-700">
              <BalanceLine label={t.processed} value={report.raw.processedKg} />
              <BalanceLine label={t.calibreOutput} value={report.raw.processedBreakdown.calibreKg} indent />
              <BalanceLine label={t.konditirskiy} value={report.raw.processedBreakdown.konditirskiyKg} indent />
              <BalanceLine
                label={t.processLoss}
                value={
                  <span className={lossToneClass(report.raw.processedBreakdown.lossKg)}>
                    {`${formatLossKg(report.raw.processedBreakdown.lossKg)} (${formatLossPct(report.raw.processedBreakdown.lossPct)})`}
                  </span>
                }
                indent
              />
            </div>

            {report.raw.processedOverageKg > 0 && (
              <div className="mt-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-900 dark:bg-amber-950/30">
                <p className="font-medium text-amber-800 dark:text-amber-400">
                  ⚠ {t.overageWarning}: {Math.round(report.raw.processedOverageKg).toLocaleString()} kg
                </p>
                <ul className="mt-1 space-y-0.5 text-xs text-amber-700 dark:text-amber-400">
                  {report.raw.cappedSerials.map((cs) => (
                    <li key={cs.serial}>
                      <button type="button" className="underline decoration-dotted" onClick={() => setPassportSerial(cs.serial)}>
                        {cs.serial}
                      </button>
                      : {cs.actualSentKg.toLocaleString()} kg → {cs.effectiveQtyKg.toLocaleString()} kg (+{cs.overageKg.toLocaleString()} kg)
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {report.raw.byType.length > 1 && (
              <div className="mt-3">
                <p className="mb-1 text-xs font-medium text-slate-500 dark:text-slate-400">{t.byType}</p>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-slate-500 dark:text-slate-400">
                      <th className="px-2 py-1 text-left">{t.turi}</th>
                      <th className="px-2 py-1 text-right">{t.openingBalance}</th>
                      <th className="px-2 py-1 text-right">{t.received}</th>
                      <th className="px-2 py-1 text-right">{t.sentToMoyka}</th>
                      <th className="px-2 py-1 text-right">{t.rawDispatched}</th>
                      <th className="px-2 py-1 text-right">{t.closingBalance}</th>
                      <th className="px-2 py-1 text-right">{t.moykada}</th>
                      <th className="px-2 py-1 text-right">{t.processed}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.raw.byType.map((bt) => (
                      <tr key={bt.typeId} className="border-t border-slate-200 dark:border-slate-700">
                        <td className="px-2 py-1">{typeName(bt.typeId)}</td>
                        <td className="px-2 py-1 text-right tabular-nums">{bt.openingKg.toLocaleString()}</td>
                        <td className="px-2 py-1 text-right tabular-nums">{bt.receivedKg.toLocaleString()}</td>
                        <td className="px-2 py-1 text-right tabular-nums">{bt.sentToMoykaKg.toLocaleString()}</td>
                        <td className="px-2 py-1 text-right tabular-nums">{bt.rawDispatchedKg.toLocaleString()}</td>
                        <td className="px-2 py-1 text-right tabular-nums">{bt.closingKg.toLocaleString()}</td>
                        <td className="px-2 py-1 text-right tabular-nums">{bt.moykadaKg.toLocaleString()}</td>
                        <td className="px-2 py-1 text-right tabular-nums">{bt.processedKg.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* FINISHED balance */}
          <div className="rounded-md border border-slate-200 p-4 dark:border-slate-700">
            <h2 className="mb-2 font-semibold text-slate-900 dark:text-slate-100">{t.finishedSection}</h2>
            <BalanceLine label={t.openingBalance} value={report.finished.openingKg} />
            <BalanceLine label={`+ ${t.produced}`} value={report.finished.producedKg} />
            <BalanceLine label={`- ${t.departed}`} value={report.finished.dispatchedKg} />
            <div className="my-1 border-t border-slate-200 dark:border-slate-700" />
            <BalanceLine label={`= ${t.closingBalanceHeld}`} value={report.finished.closingKg} bold />

            <div className="mt-3">
              <p className="mb-1 text-xs font-medium text-slate-500 dark:text-slate-400">{t.byCalibre}</p>
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-slate-500 dark:text-slate-400">
                    <th className="px-2 py-1 text-left">{t.kalibr}</th>
                    <th className="px-2 py-1 text-right">{t.openingBalance}</th>
                    <th className="px-2 py-1 text-right">{t.produced}</th>
                    <th className="px-2 py-1 text-right">{t.departed}</th>
                    <th className="px-2 py-1 text-right">{t.closingBalance}</th>
                  </tr>
                </thead>
                <tbody>
                  {report.finished.byCalibre.map((bc) => (
                    <tr key={bc.calibreId} className="border-t border-slate-200 dark:border-slate-700">
                      <td className="px-2 py-1">{calibreLabel(bc.calibreId)}</td>
                      <td className="px-2 py-1 text-right tabular-nums">{bc.openingKg.toLocaleString()}</td>
                      <td className="px-2 py-1 text-right tabular-nums">{bc.producedKg.toLocaleString()}</td>
                      <td className="px-2 py-1 text-right tabular-nums">{bc.dispatchedKg.toLocaleString()}</td>
                      <td className="px-2 py-1 text-right tabular-nums">{bc.closingKg.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Section B: quality record */}
          <div className="overflow-x-auto rounded-md border border-slate-200 dark:border-slate-700">
            <div className="border-b border-slate-200 bg-slate-50 px-4 py-2 font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-100">
              {t.qualityRecord}
            </div>
            <table className="w-full min-w-[860px] border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-900/60">
                  <th className={th}>{t.seriya}</th>
                  <th className={th}>{t.turi}</th>
                  <th className={th}>{t.intake}</th>
                  <th className={th}>{t.delivered}</th>
                  <th className={th}>{t.target}</th>
                  <th className={th} aria-label={t.detail} />
                </tr>
              </thead>
              <tbody>
                {report.qualityRecord.map((qr) => (
                  <tr key={qr.serial} className="border-b border-slate-200 dark:border-slate-700">
                    <td className={`${td} whitespace-nowrap font-mono text-slate-900 dark:text-slate-100`}>
                      <span className="inline-flex items-center gap-1.5">
                        {qr.serial}
                        <PartiyaBadge partiyaNo={qr.partiyaNo} typeName={typeName(qr.typeId)} />
                      </span>
                    </td>
                    <td className={`${td} whitespace-nowrap text-slate-700 dark:text-slate-300`}>{typeName(qr.typeId)}</td>
                    <td className={`${td} whitespace-nowrap text-slate-700 dark:text-slate-300`}>
                      {qr.intakeLab ? `${qr.intakeLab.moisturePct}% / ${qr.intakeLab.so2MgKg ?? t.naturalNoTarget}` : '—'}
                    </td>
                    <td className={`${td} whitespace-nowrap`}>
                      {qr.deliveredLab ? (
                        <>
                          {qr.deliveredLab.moisturePct}% / {qr.deliveredLab.so2MgKg ?? '—'}{' '}
                          {qr.deliveredLab.verdict === 'o_tdi' ? (
                            <span className="font-medium text-emerald-600 dark:text-emerald-400">{t.verdictPassed}</span>
                          ) : (
                            <span className="font-medium text-red-600 dark:text-red-400">{t.verdictRewash}</span>
                          )}
                        </>
                      ) : (
                        <span className="text-slate-400">{t.untested}</span>
                      )}
                    </td>
                    <td className={`${td} whitespace-nowrap text-slate-700 dark:text-slate-300`}>
                      {qr.targetSo2MgKg === null ? t.naturalNoTarget : `${qr.targetMoisturePct}% / ${qr.targetSo2MgKg} ppm`}
                    </td>
                    <td className={`${td} text-right`}>
                      <button
                        type="button"
                        className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                        onClick={() => setPassportSerial(qr.serial)}
                      >
                        →
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Raw dispatch (2026-07-31) -- kept as its own collapsed section,
              never merged with the finished-goods dispatches list below, so
              raw-taken and washed-and-collected are shown distinctly (per
              the task's own requirement). Same collapsed-by-default shape,
              own toggle state. */}
          <div className="rounded-md border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setRawDetailOpen(!rawDetailOpen)}
              className="flex w-full items-center justify-between px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/60"
            >
              <span>{t.rawDispatches} ({report.raw.dispatches.length})</span>
              <span>{rawDetailOpen ? '▲' : '▼'}</span>
            </button>
            {rawDetailOpen && (
              <div className="space-y-2 border-t border-slate-200 p-4 dark:border-slate-700">
                {report.raw.dispatches.length === 0 ? (
                  <p className="text-sm text-slate-400">{t.noData}</p>
                ) : (
                  report.raw.dispatches.map((d, i) => (
                    <div key={`${d.requestId}-${d.serial}-${i}`} className="rounded-md border border-slate-200 p-3 text-sm dark:border-slate-700">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-700 dark:text-slate-300">
                        <span className="font-mono font-medium">{d.serial}</span>
                        <span>{d.plate}</span>
                        <span>{d.driver}</span>
                        <span className="text-slate-400">{formatDate(d.requestDate)}</span>
                      </div>
                      <div className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                        {d.weightKg.toLocaleString()} kg − {d.boxMassKg.toLocaleString()} kg tara = {d.netKg.toLocaleString()} kg
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Old-KN collections (2026-08-05) -- own top-level section, own
              collapsed-by-default shape, never merged with raw dispatch or
              the finished-goods dispatches list -- old-KN is a distinct
              product, not raw material. No opening/closing balance here
              (old_kn_pools tracks that separately) -- just the period total,
              always visible, plus the collapsible events list, mirroring the
              raw-dispatch block above. */}
          <div>
            <h2 className="mb-2 font-semibold text-slate-900 dark:text-slate-100">{t.oldKnSection}</h2>
            <BalanceLine label={t.oldKnCollected} value={report.oldKn.collectedKg} bold />
          </div>
          <div className="rounded-md border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setOldKnDetailOpen(!oldKnDetailOpen)}
              className="flex w-full items-center justify-between px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/60"
            >
              <span>
                {t.oldKnCollections} ({report.oldKn.collections.length})
              </span>
              <span>{oldKnDetailOpen ? '▲' : '▼'}</span>
            </button>
            {oldKnDetailOpen && (
              <div className="space-y-2 border-t border-slate-200 p-4 dark:border-slate-700">
                {report.oldKn.collections.length === 0 ? (
                  <p className="text-sm text-slate-400">{t.noData}</p>
                ) : (
                  report.oldKn.collections.map((c, i) => (
                    <div key={`${c.requestId}-${i}`} className="rounded-md border border-slate-200 p-3 text-sm dark:border-slate-700">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-700 dark:text-slate-300">
                        <span className="font-medium">{typeName(c.typeId)}</span>
                        <span>{c.plate}</span>
                        <span>{c.driver}</span>
                        <span className="text-slate-400">{formatDate(c.requestDate)}</span>
                      </div>
                      <div className="mt-1 text-xs text-slate-600 dark:text-slate-400">{c.collectedKg.toLocaleString()} kg</div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Collapsed, never absent (requirement C): dispatch trips + gate/staff detail */}
          <div className="rounded-md border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setDetailOpen(!detailOpen)}
              className="flex w-full items-center justify-between px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/60"
            >
              <span>{t.dispatches} ({report.dispatches.length})</span>
              <span>{detailOpen ? '▲' : '▼'}</span>
            </button>
            {detailOpen && (
              <div className="space-y-3 border-t border-slate-200 p-4 dark:border-slate-700">
                {report.dispatches.length === 0 ? (
                  <p className="text-sm text-slate-400">{t.noData}</p>
                ) : (
                  report.dispatches.map((d) => (
                    <div key={d.requestId} className="rounded-md border border-slate-200 p-3 text-sm dark:border-slate-700">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-700 dark:text-slate-300">
                        <span className="font-medium">{d.plate}</span>
                        <FuraBadge truckType={d.truckType} />
                        <span>{d.driver}</span>
                        <span>{formatDate(d.requestDate)}</span>
                        <span className="text-slate-400">{formatDate(d.departedAt)}</span>
                        {/* A fura has no gate net, so its loaded total is
                            stated explicitly rather than left to be summed
                            off the pallet list below. */}
                        {d.truckType === 'fura' && (
                          <span className="tabular-nums text-slate-500 dark:text-slate-400">
                            {d.loadedKg.toLocaleString()} kg
                          </span>
                        )}
                      </div>
                      {/* Qorovul's gate record for a fura: car photo in,
                          nakladnoy out. Regular dispatches render nothing
                          here — their gate evidence lives on the weighing
                          and is shown in the serial passport. */}
                      {d.truckType === 'fura' && (d.photos?.kirdi || d.photos?.chiqdi) && (
                        <div className="mt-2 flex items-center gap-2">
                          <GatePhoto path={d.photos?.kirdi ?? null} label="Moshina rasmi (kirdi)"
                                     bucket="chiqim-fura-photos" thumbnail />
                          <GatePhoto path={d.photos?.chiqdi ?? null} label="Nakladnoy rasmi (chiqdi)"
                                     bucket="chiqim-fura-photos" thumbnail />
                        </div>
                      )}
                      <ul className="mt-2 space-y-0.5 text-xs text-slate-600 dark:text-slate-400">
                        {d.pallets.map((p) => (
                          <li key={p.barcode2} className="font-mono">
                            {p.barcode2} — {calibreLabel(p.calibreId)} — {p.weightKg.toLocaleString()} kg
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {passportSerial && (
        <ErrorBoundary label="Seriya pasporti">
          <SerialPassportModal serial={passportSerial} onClose={() => setPassportSerial(null)} typeName={typeName} calibreLabel={calibreLabel} />
        </ErrorBoundary>
      )}
    </div>
  )
}
