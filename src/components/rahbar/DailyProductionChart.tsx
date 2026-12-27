import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { buildDailySeries, formatUzDay, axisTicks, formatAxisKg, labelIndices } from '../../lib/dailyProduction'
import { fmt } from './dashboardTheme'

// "Kunlik ishlab chiqarish dinamikasi" (decision 0263). One combined chart,
// one y-axis in kg:
//   green bars  -- cumulative output from the first day of the period
//   blue line   -- that day's output (straight segments, real values)
// Both come from the same per-day rows (rahbar_dashboard_ledger.
// dailyProduced, migration 0173), so the last bar equals the header total
// and the header total equals finished.producedKg for the period.
// Plain SVG, like components/finance/MonthBars.tsx -- the app has no chart
// library. Hover a day (or tap it on touch) for the tooltip; a screen-reader
// table mirrors the chart. Colours validated with the dataviz validator:
// light #43B581 / #3185F6, dark #34A874 / #5B9CF5.

interface Props {
  rows: { date: string; kg: number }[]
  from: string
  to: string
  /** e.g. "Bu oy jami", "O'tgan oy jami", "Davr jami" */
  totalLabel: string
  loading?: boolean
}

const HEIGHT = 250
const PAD = { top: 16, right: 8, bottom: 28, left: 44 }
const MIN_BAND = 16 // px per day before the plot scrolls sideways

function ChartIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-5 w-5 shrink-0 text-[#3185F6] dark:text-[#5B9CF5]" aria-hidden="true">
      <rect x="2" y="10" width="4" height="8" rx="1" fill="currentColor" opacity="0.55" />
      <rect x="8" y="6" width="4" height="12" rx="1" fill="currentColor" opacity="0.8" />
      <rect x="14" y="2" width="4" height="16" rx="1" fill="currentColor" />
    </svg>
  )
}

function CalendarIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <rect x="3" y="4.5" width="14" height="12.5" rx="2" />
      <path d="M3 8.5h14M7 2.5v4M13 2.5v4" strokeLinecap="round" />
    </svg>
  )
}

/** Bar with a 4px rounded top, flat on the baseline. */
function barPath(x: number, y: number, w: number, h: number): string {
  if (h <= 0) return ''
  const r = Math.min(4, w / 2, h)
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`
}

export function DailyProductionChart({ rows, from, to, totalLabel, loading }: Props) {
  const points = useMemo(() => buildDailySeries(rows, from, to), [rows, from, to])
  const total = points.length ? points[points.length - 1].cumulativeKg : 0

  // Measure the available width; below MIN_BAND per day the SVG keeps its
  // own width and the wrapper scrolls horizontally instead of squeezing.
  const wrapRef = useRef<HTMLDivElement>(null)
  const [wrapWidth, setWrapWidth] = useState(0)
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setWrapWidth(Math.floor(e.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const [scrollLeft, setScrollLeft] = useState(0)
  const [active, setActive] = useState<number | null>(null)
  useEffect(() => setActive(null), [from, to])

  const n = points.length
  const width = Math.max(wrapWidth, PAD.left + PAD.right + n * MIN_BAND)
  const plotW = Math.max(0, width - PAD.left - PAD.right)
  const plotH = HEIGHT - PAD.top - PAD.bottom
  const band = n ? plotW / n : 0
  const barW = Math.max(3, Math.min(band * 0.78, 34))

  const ticks = axisTicks(total)
  const yMax = ticks[ticks.length - 1] || 1
  const y = (v: number) => PAD.top + plotH - (v / yMax) * plotH
  const cx = (i: number) => PAD.left + band * i + band / 2
  const labels = labelIndices(points, band)

  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${cx(i).toFixed(1)},${y(p.kg).toFixed(1)}`).join(' ')

  const act = active !== null ? points[active] : null
  // Tooltip anchor: above the taller of the bar top and the line point.
  const tipX = active !== null ? cx(active) : 0
  const tipY = act ? Math.min(y(act.cumulativeKg), y(act.kg)) : 0
  const TIP_W = 168
  const GAP = 12 // space between the tooltip and the day it points at
  // The plot wrapper scrolls sideways, which also clips vertically, so the
  // tooltip must stay inside the chart's own box. Measure its real height
  // and place it ABOVE the day when it fits; otherwise (tall bars near the
  // end of a month) BESIDE the day -- to the left on the right half, to the
  // right on the left half -- vertically centred on the point and clamped
  // to the chart. Never above or below the box.
  const tipRef = useRef<HTMLDivElement>(null)
  const [tipH, setTipH] = useState(72)
  useLayoutEffect(() => {
    if (tipRef.current) setTipH(tipRef.current.offsetHeight)
  }, [active])
  // On a phone the plot is wider than the card and scrolls sideways, so
  // "inside the chart" means inside the part currently scrolled into view.
  const viewL = scrollLeft
  const viewR = Math.min(width, scrollLeft + (wrapWidth || width))
  const fitsAbove = tipY - GAP - tipH >= 0
  const side: 'above' | 'left' | 'right' = fitsAbove ? 'above' : tipX > (viewL + viewR) / 2 ? 'left' : 'right'
  const clampX = (x: number) => Math.min(Math.max(x, viewL + 4), viewR - TIP_W - 4)
  const tipLeft =
    side === 'above' ? clampX(tipX - TIP_W / 2) : side === 'left' ? clampX(tipX - GAP - TIP_W) : clampX(tipX + GAP)
  const tipTop = side === 'above' ? tipY - GAP - tipH : Math.min(Math.max(tipY - tipH / 2, 4), HEIGHT - tipH - 4)
  // Arrow offset along the edge it sits on, pointing at the day.
  const arrowLeft = Math.min(Math.max(tipX - tipLeft - 6, 10), TIP_W - 22)
  const arrowTop = Math.min(Math.max(tipY - tipTop - 6, 10), tipH - 22)

  return (
    <section className="rounded-2xl border border-[#E2E6ED] bg-white p-5 sm:p-6 dark:border-slate-700 dark:bg-slate-900">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 sm:text-lg dark:text-slate-100">
            <ChartIcon />
            Kunlik ishlab chiqarish dinamikasi
          </h2>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#43B581] dark:bg-[#34A874]" aria-hidden="true" />
              Umumiy ishlab chiqarish (kg)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#3185F6] dark:bg-[#5B9CF5]" aria-hidden="true" />
              Kunlik ishlab chiqarish (kg)
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2 rounded-xl bg-slate-100 px-3.5 py-2 dark:bg-slate-800">
          <CalendarIcon />
          <span className="text-sm text-slate-500 dark:text-slate-400">{totalLabel}:</span>
          <span className="text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {loading ? '…' : fmt(total)} <span className="text-sm font-semibold">kg</span>
          </span>
        </div>
      </div>

      <div ref={wrapRef} className="mt-4 overflow-x-auto" onScroll={(e) => setScrollLeft(e.currentTarget.scrollLeft)}>
        {loading ? (
          <div className="flex items-center justify-center text-sm text-slate-400" style={{ height: HEIGHT }}>
            Yuklanmoqda…
          </div>
        ) : n === 0 ? (
          <div className="flex items-center justify-center text-sm text-slate-400" style={{ height: HEIGHT }}>
            Ma'lumot yo'q
          </div>
        ) : (
          <div className="relative" style={{ width }} onPointerLeave={(e) => e.pointerType === 'mouse' && setActive(null)}>
            <svg width={width} height={HEIGHT} role="img" aria-label={`Kunlik ishlab chiqarish, ${formatUzDay(from)} — ${formatUzDay(to)}, jami ${fmt(total)} kg`}>
              {/* grid + y labels */}
              {ticks.map((t) => (
                <g key={t}>
                  <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} className="stroke-slate-200 dark:stroke-slate-700" strokeWidth={1} strokeDasharray={t === 0 ? undefined : '3 4'} />
                  <text x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-slate-500 text-[11px] tabular-nums dark:fill-slate-400">
                    {formatAxisKg(t)}
                  </text>
                </g>
              ))}

              {/* cumulative bars */}
              {points.map((p, i) => (
                <path
                  key={p.date}
                  d={barPath(cx(i) - barW / 2, y(p.cumulativeKg), barW, PAD.top + plotH - y(p.cumulativeKg))}
                  className={active === i ? 'fill-[#6fcb9f] dark:fill-[#4cc08b]' : 'fill-[#43B581] dark:fill-[#34A874]'}
                />
              ))}

              {/* daily line + markers (2px surface ring) */}
              <path d={linePath} fill="none" className="stroke-[#3185F6] dark:stroke-[#5B9CF5]" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              {points.map((p, i) => (
                <circle
                  key={p.date}
                  cx={cx(i)}
                  cy={y(p.kg)}
                  r={active === i ? 5 : 4}
                  className="fill-[#3185F6] stroke-white dark:fill-[#5B9CF5] dark:stroke-slate-900"
                  strokeWidth={2}
                />
              ))}

              {/* x labels */}
              {labels.map((i) => (
                <text key={points[i].date} x={cx(i)} y={HEIGHT - 8} textAnchor="middle" className="fill-slate-500 text-[11px] dark:fill-slate-400">
                  {formatUzDay(points[i].date)}
                </text>
              ))}

              {/* hit targets: one full-height column per day, wider than the marks */}
              {points.map((p, i) => (
                <rect
                  key={p.date}
                  x={PAD.left + band * i}
                  y={PAD.top}
                  width={band}
                  height={plotH}
                  fill="transparent"
                  onPointerEnter={(e) => e.pointerType === 'mouse' && setActive(i)}
                  onClick={() => setActive((cur) => (cur === i ? null : i))}
                  style={{ cursor: 'pointer' }}
                />
              ))}
            </svg>

            {total === 0 && (
              <div className="pointer-events-none absolute inset-x-0 flex justify-center text-sm text-slate-400" style={{ top: PAD.top + plotH / 2 - 10 }}>
                Bu davrda ishlab chiqarish qayd etilmagan
              </div>
            )}

            {act && (
              <div
                className="pointer-events-none absolute z-10 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-md dark:border-slate-700 dark:bg-slate-800"
                ref={tipRef}
                style={{ left: tipLeft, top: tipTop, width: TIP_W }}
                role="status"
              >
                <div className="mb-1 text-slate-500 dark:text-slate-400">{formatUzDay(act.date)}</div>
                <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#43B581] dark:bg-[#34A874]" aria-hidden="true" />
                  Jami: <span className="ml-auto font-bold tabular-nums text-slate-900 dark:text-slate-100">{fmt(act.cumulativeKg)} kg</span>
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#3185F6] dark:bg-[#5B9CF5]" aria-hidden="true" />
                  Kunlik: <span className="ml-auto font-bold tabular-nums text-slate-900 dark:text-slate-100">{fmt(act.kg)} kg</span>
                </div>
                {/* pointer toward the selected day */}
                {side === 'above' ? (
                  <span
                    className="absolute -bottom-1.5 h-3 w-3 rotate-45 border-b border-r border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800"
                    style={{ left: arrowLeft }}
                    aria-hidden="true"
                  />
                ) : (
                  <span
                    className={`absolute h-3 w-3 rotate-45 border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800 ${
                      side === 'left' ? '-right-1.5 border-r border-t' : '-left-1.5 border-b border-l'
                    }`}
                    style={{ top: arrowTop }}
                    aria-hidden="true"
                  />
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* screen-reader table view */}
      <table className="sr-only">
        <caption>Kunlik ishlab chiqarish</caption>
        <thead>
          <tr>
            <th>Sana</th>
            <th>Kunlik, kg</th>
            <th>Jami, kg</th>
          </tr>
        </thead>
        <tbody>
          {points.map((p) => (
            <tr key={p.date}>
              <td>{formatUzDay(p.date)}</td>
              <td>{fmt(p.kg)}</td>
              <td>{fmt(p.cumulativeKg)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
