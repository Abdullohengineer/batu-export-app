import ExcelJS from 'exceljs'
import type { ClientReport } from './clientReport'
import { CLIENT_REPORT_LABELS, type ReportLocale } from './clientReportLabels'
import { toExcelDate, EXCEL_DATE_FORMAT } from './formatDate'
import { lossExportValue, formatLossPct } from './formatLoss'

// §3.2.7 requirement E: Excel output (no PDF -- no such dependency exists
// in this codebase; this sheet is designed to print directly). Same
// `exceljs` choice §3.2.4's export already made (DECISIONS.md "Reporting
// query engine" -- xlsx/SheetJS carries an unpatched advisory).
//
// Unlike the UI's collapsed-by-default detail (requirement C), the Excel
// export always includes dispatch trip detail -- a printed document has no
// "click to expand," so collapsed-but-reachable becomes "printed in full."
export interface ClientReportLookups {
  typeName: (id: string) => string
  calibreLabel: (id: string) => string
}

export async function buildClientReportWorkbook(
  report: ClientReport,
  locale: ReportLocale,
  lookups: ClientReportLookups,
): Promise<ExcelJS.Workbook> {
  const t = CLIENT_REPORT_LABELS[locale]
  const wb = new ExcelJS.Workbook()
  const sheet = wb.addWorksheet(t.title)

  sheet.addRow([`BATU EXPORT — ${t.title}`]).font = { bold: true, size: 14 }
  sheet.addRow([report.owner.name]).font = { bold: true }
  sheet.addRow([`${t.period}: ${report.period.from} — ${report.period.to}`])
  sheet.addRow([t.weightBasis])
  sheet.addRow([t.dateBasisRaw])
  sheet.addRow([t.dateBasisFinished])
  sheet.addRow([])

  // ---- RAW ----
  sheet.addRow([t.rawSection]).font = { bold: true, size: 12 }
  sheet.addRow([t.openingBalance, report.raw.openingKg])
  sheet.addRow([`+ ${t.received}`, report.raw.receivedKg])
  sheet.addRow([`- ${t.sentToMoyka}`, report.raw.sentToMoykaKg])
  sheet.addRow([`- ${t.rawDispatched}`, report.raw.rawDispatchedKg])
  const closingRawRow = sheet.addRow([`= ${t.closingBalance}`, report.raw.closingKg])
  closingRawRow.font = { bold: true }
  const moykadaRow = sheet.addRow([t.moykada, report.raw.moykadaKg])
  moykadaRow.font = { bold: true }

  sheet.addRow([])
  sheet.addRow([t.processed, report.raw.processedKg])
  sheet.addRow(['    ' + t.calibreOutput, report.raw.processedBreakdown.calibreKg])
  sheet.addRow(['    ' + t.konditirskiy, report.raw.processedBreakdown.konditirskiyKg])
  sheet.addRow(['    ' + t.processLoss, lossExportValue(report.raw.processedBreakdown.lossKg), formatLossPct(report.raw.processedBreakdown.lossPct)])

  if (report.raw.processedOverageKg > 0) {
    sheet.addRow([])
    const warnRow = sheet.addRow([t.overageWarning, report.raw.processedOverageKg])
    warnRow.font = { bold: true, color: { argb: 'FFCC0000' } }
    for (const cs of report.raw.cappedSerials) {
      sheet.addRow(['  ' + cs.serial, cs.actualSentKg, cs.effectiveQtyKg, cs.overageKg])
    }
  }

  if (report.raw.byType.length > 0) {
    sheet.addRow([])
    sheet.addRow([t.byType]).font = { bold: true }
    sheet.addRow([t.turi, t.openingBalance, t.received, t.sentToMoyka, t.rawDispatched, t.closingBalance, t.moykada, t.processed]).font = {
      bold: true,
    }
    for (const bt of report.raw.byType) {
      sheet.addRow([
        lookups.typeName(bt.typeId),
        bt.openingKg,
        bt.receivedKg,
        bt.sentToMoykaKg,
        bt.rawDispatchedKg,
        bt.closingKg,
        bt.moykadaKg,
        bt.processedKg,
      ])
    }
  }
  sheet.addRow([])

  // Raw dispatch (2026-07-31) -- printed in full here (Excel has no
  // collapsed state), kept as its own block, never merged with the
  // finished-goods dispatches section below.
  if (report.raw.dispatches.length > 0) {
    sheet.addRow([t.rawDispatches]).font = { bold: true, size: 12 }
    sheet.addRow([t.seriya, t.plate, t.driver, 'Sana / Дата', t.weight, 'Tara / Тара', 'Netto / Нетто']).font = { bold: true }
    for (const d of report.raw.dispatches) {
      const excelRow = sheet.addRow([d.serial, d.plate, d.driver, toExcelDate(d.requestDate), d.weightKg, d.boxMassKg, d.netKg])
      excelRow.getCell(4).numFmt = EXCEL_DATE_FORMAT
    }
    sheet.addRow([])
  }

  // ---- OLD-KN (2026-08-05) ---- own block, never merged with raw dispatch
  // or the finished-goods dispatches section -- old-KN is a distinct
  // product, not raw material.
  sheet.addRow([t.oldKnSection]).font = { bold: true, size: 12 }
  const oldKnTotalRow = sheet.addRow([t.oldKnCollected, report.oldKn.collectedKg])
  oldKnTotalRow.font = { bold: true }
  if (report.oldKn.collections.length > 0) {
    sheet.addRow([])
    sheet.addRow([t.oldKnCollections]).font = { bold: true }
    sheet.addRow([t.turi, t.plate, t.driver, 'Sana / Дата', t.weight]).font = { bold: true }
    for (const c of report.oldKn.collections) {
      const excelRow = sheet.addRow([lookups.typeName(c.typeId), c.plate, c.driver, toExcelDate(c.requestDate), c.collectedKg])
      excelRow.getCell(4).numFmt = EXCEL_DATE_FORMAT
    }
  }
  sheet.addRow([])

  // ---- FINISHED ----
  sheet.addRow([t.finishedSection]).font = { bold: true, size: 12 }
  sheet.addRow([t.openingBalance, report.finished.openingKg])
  sheet.addRow([`+ ${t.produced}`, report.finished.producedKg])
  sheet.addRow([`- ${t.departed}`, report.finished.dispatchedKg])
  const closingFinRow = sheet.addRow([`= ${t.closingBalanceHeld}`, report.finished.closingKg])
  closingFinRow.font = { bold: true }
  sheet.addRow([])
  sheet.addRow([t.byCalibre]).font = { bold: true }
  sheet.addRow([t.kalibr, t.openingBalance, t.produced, t.departed, t.closingBalance]).font = { bold: true }
  for (const bc of report.finished.byCalibre) {
    sheet.addRow([lookups.calibreLabel(bc.calibreId), bc.openingKg, bc.producedKg, bc.dispatchedKg, bc.closingKg])
  }
  sheet.addRow([])

  // ---- Section B: quality record ----
  sheet.addRow([t.qualityRecord]).font = { bold: true, size: 12 }
  sheet.addRow([
    t.seriya,
    t.turi,
    'Kelgan sana / Дата прибытия',
    `${t.intake} ${t.moisture}`,
    `${t.intake} ${t.so2}`,
    `${t.delivered} ${t.moisture}`,
    `${t.delivered} ${t.so2}`,
    t.verdict,
    t.target,
  ]).font = { bold: true }
  for (const qr of report.qualityRecord) {
    const targetText = qr.targetSo2MgKg === null && qr.targetMoisturePct === null ? t.naturalNoTarget : `${qr.targetMoisturePct ?? '—'}% / ${qr.targetSo2MgKg === null ? t.naturalNoTarget : qr.targetSo2MgKg + ' ppm'}`
    const excelRow = sheet.addRow([
      qr.serial,
      lookups.typeName(qr.typeId),
      toExcelDate(qr.arrivalDate),
      qr.intakeLab?.moisturePct ?? '',
      qr.intakeLab?.so2MgKg ?? (qr.targetSo2MgKg === null ? t.naturalNoTarget : ''),
      qr.deliveredLab?.moisturePct ?? '',
      qr.deliveredLab?.so2MgKg ?? (qr.deliveredLab && qr.targetSo2MgKg === null ? t.naturalNoTarget : ''),
      qr.deliveredLab ? (qr.deliveredLab.verdict === 'o_tdi' ? t.verdictPassed : t.verdictRewash) : t.untested,
      targetText,
    ])
    excelRow.getCell(3).numFmt = EXCEL_DATE_FORMAT
  }
  sheet.addRow([])

  // ---- Collapsed-in-UI detail, printed in full here: dispatch trips ----
  sheet.addRow([t.dispatches]).font = { bold: true, size: 12 }
  for (const d of report.dispatches) {
    const excelRow = sheet.addRow([d.plate, d.driver, toExcelDate(d.requestDate), toExcelDate(d.departedAt)])
    excelRow.font = { bold: true }
    excelRow.getCell(3).numFmt = EXCEL_DATE_FORMAT
    excelRow.getCell(4).numFmt = EXCEL_DATE_FORMAT
    sheet.addRow(['', 'Barcode #2', t.kalibr, t.weight])
    for (const p of d.pallets) {
      sheet.addRow(['', p.barcode2, lookups.calibreLabel(p.calibreId), p.weightKg])
    }
  }

  sheet.columns.forEach((col) => {
    col.width = 20
  })

  return wb
}

export async function downloadClientReportExcel(report: ClientReport, locale: ReportLocale, lookups: ClientReportLookups): Promise<void> {
  const wb = await buildClientReportWorkbook(report, locale, lookups)
  const buffer = await wb.xlsx.writeBuffer()
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  const safeName = report.owner.name.replace(/\s+/g, '-')
  a.download = `mijoz-hisoboti-${safeName}-${report.period.from}-${report.period.to}.xlsx`
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
