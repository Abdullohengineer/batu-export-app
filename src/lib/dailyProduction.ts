// Daily production series for the Rahbar dashboard chart (decision 0263).
// Pure functions only, so the maths is unit-tested apart from the SVG.
//
// Input: the ledger's dailyProduced rows (one per day, migration 0173).
// Output: every calendar day from..to, in order, with that day's kg and the
// running total since the first day. A day missing from the input counts as
// 0 (the RPC already returns every day; this is only a safety net). A zero
// day keeps the running total flat: no interpolation, no smoothing.

export interface DailyPoint {
  date: string // YYYY-MM-DD
  kg: number // produced that day
  cumulativeKg: number // produced from the first day through this day
}

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

export function buildDailySeries(rows: { date: string; kg: number }[], from: string, to: string): DailyPoint[] {
  if (!from || !to || from > to) return []
  const byDate = new Map<string, number>()
  for (const r of rows) byDate.set(r.date, (byDate.get(r.date) ?? 0) + r.kg)
  const out: DailyPoint[] = []
  let running = 0
  // Hard cap so a malformed range can never spin: ~3 years of days.
  for (let date = from, i = 0; date <= to && i < 1200; date = addDays(date, 1), i++) {
    const kg = byDate.get(date) ?? 0
    running += kg
    out.push({ date, kg, cumulativeKg: running })
  }
  return out
}

const UZ_MONTH_SHORT = ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avg', 'sen', 'okt', 'noy', 'dek']

/** "2026-08-15" -> "15-avg" */
export function formatUzDay(iso: string): string {
  const [, m, d] = iso.split('-').map(Number)
  return `${d}-${UZ_MONTH_SHORT[(m ?? 1) - 1] ?? ''}`
}

/** Readable y-axis ticks from 0 up to at least max: 0, 25k, 50k... (about 5 steps). */
export function axisTicks(max: number): number[] {
  if (!(max > 0)) return [0]
  const raw = max / 5
  const mag = 10 ** Math.floor(Math.log10(raw))
  const n = raw / mag
  const step = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag
  const ticks: number[] = []
  for (let v = 0; v < max + step; v += step) ticks.push(v)
  return ticks
}

/** 125000 -> "125k", 2500 -> "2.5k", 800 -> "800" */
export function formatAxisKg(v: number): string {
  if (v >= 1000) {
    const k = v / 1000
    return `${Number.isInteger(k) ? k : k.toFixed(1)}k`
  }
  return String(Math.round(v))
}

/**
 * Which x-axis labels to show: every `step`-th day, chosen so labels sit at
 * least `minGapPx` apart. Steps are 1, 2, 5, 7, 10, 14, then multiples of 7.
 * Index 0 is always labelled; the rest fall on day numbers that are
 * multiples of the step when step >= 5 (5-avg, 10-avg, ...), like the
 * reference, otherwise every step-th index.
 */
export function labelIndices(points: DailyPoint[], bandPx: number, minGapPx = 52): number[] {
  if (points.length === 0) return []
  const need = Math.max(1, Math.ceil(minGapPx / Math.max(bandPx, 1)))
  const steps = [1, 2, 5, 7, 10, 14, 21, 28, 35, 42, 56, 70, 84]
  const step = steps.find((s) => s >= need) ?? Math.ceil(need / 7) * 7
  if (step === 1) return points.map((_, i) => i)
  const out = [0]
  const multiplesOfDay = step >= 5 && step <= 10 && points.length <= 62
  points.forEach((p, i) => {
    if (i === 0) return
    const ok = multiplesOfDay ? Number(p.date.slice(8, 10)) % step === 0 : i % step === 0
    // keep a full step of room after the previous label
    if (ok && i - out[out.length - 1] >= Math.ceil(step * 0.8)) out.push(i)
  })
  return out
}
