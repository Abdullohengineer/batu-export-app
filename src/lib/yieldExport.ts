import ExcelJS from 'exceljs'
import type { YieldRow } from './yield'
import { YIELD_LOSS_BASIS_NOTE } from './yield'
import { toExcelDate, EXCEL_DATE_FORMAT } from './formatDate'
import { lossExportValue } from './formatLoss'

// §3.2.8 Excel export — same `exceljs` choice every other saved view's
// export already made (see DECISIONS.md "Reporting query engine").
export interface YieldExportLookups {
  ownerName: (id: string) => string
  typeName: (id: string) => string
  calibreLabel: (id: string) => string
}

const HEADER = [
  'Seriya',
  'Buyurtmachi',
  'Tur',
  'Tugagan sana',
  'Qayta tekshirilgan',
  'Xom (yuborilgan), kg',
  'Ortiqcha yuborilgan, kg',
  'Chiqish, kg',
  "Yo'qotish (-) / Ortiqcha (+), kg",
  "Yo'qotish (-) / Ortiqcha (+), %",
  'Yalpi hosildorlik, %',
  'Quruq moddaga solishtirilgan yo\'qotish, %',
  'Kirish namligi, %',
  'Chiqish namligi, %',
]

export async function buildYieldWorkbook(rows: YieldRow[], from: string, to: string, lookups: YieldExportLookups): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook()
  const sheet = wb.addWorksheet('Hosildorlik')

  sheet.addRow(['BATU EXPORT — Hosildorlik (§3.2.8)']).font = { bold: true, size: 14 }
  sheet.addRow([`Davr: ${from} — ${to}`])
  sheet.addRow([YIELD_LOSS_BASIS_NOTE])
  sheet.addRow([])

  const headerRow = sheet.addRow(HEADER)
  headerRow.font = { bold: true }

  for (const row of rows) {
    const excelRow = sheet.addRow([
      row.serial,
      lookups.ownerName(row.ownerId),
      lookups.typeName(row.typeId),
      toExcelDate(row.completedDate),
      row.rewashed ? 'Ha' : "Yo'q",
      row.rawConsumedKg,
      row.rawOverageKg > 0 ? row.rawOverageKg : '',
      row.outputKg,
      lossExportValue(row.lossKg),
      lossExportValue(row.lossPct),
      row.grossYieldPct,
      row.dryMatterAvailable ? lossExportValue(row.trueLossPct) : "ma'lumot yo'q",
      row.intakeMoisturePct ?? '',
      row.deliveredMoisturePct ?? '',
    ])
    excelRow.getCell(4).numFmt = EXCEL_DATE_FORMAT
  }

  sheet.columns.forEach((col) => {
    col.width = 18
  })

  return wb
}

export async function downloadYieldExcel(rows: YieldRow[], from: string, to: string, lookups: YieldExportLookups): Promise<void> {
  const wb = await buildYieldWorkbook(rows, from, to, lookups)
  const buffer = await wb.xlsx.writeBuffer()
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `hosildorlik-${from}-${to}.xlsx`
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
