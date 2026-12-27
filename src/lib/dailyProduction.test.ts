/// <reference types="node" />
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildDailySeries, formatUzDay, axisTicks, formatAxisKg, labelIndices } from './dailyProduction.ts'

test('buildDailySeries: running total, zero days stay flat', () => {
  const s = buildDailySeries(
    [
      { date: '2026-08-01', kg: 5000 },
      { date: '2026-08-02', kg: 3000 },
      { date: '2026-08-03', kg: 0 },
      { date: '2026-08-04', kg: 4000 },
      { date: '2026-08-05', kg: 6000 },
    ],
    '2026-08-01',
    '2026-08-05',
  )
  assert.deepEqual(
    s.map((p) => [p.date.slice(8), p.kg, p.cumulativeKg]),
    [
      ['01', 5000, 5000],
      ['02', 3000, 8000],
      ['03', 0, 8000],
      ['04', 4000, 12000],
      ['05', 6000, 18000],
    ],
  )
})

test('buildDailySeries: missing days are filled with 0, never skipped', () => {
  const s = buildDailySeries([{ date: '2026-12-03', kg: 100 }], '2026-12-01', '2026-12-04')
  assert.equal(s.length, 4)
  assert.deepEqual(s.map((p) => p.kg), [0, 0, 100, 0])
  assert.deepEqual(s.map((p) => p.cumulativeKg), [0, 0, 100, 100])
})

test('buildDailySeries: crosses month ends, empty for bad ranges', () => {
  const s = buildDailySeries([], '2026-11-29', '2026-12-02')
  assert.deepEqual(s.map((p) => p.date), ['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02'])
  assert.deepEqual(buildDailySeries([], '2026-12-05', '2026-12-01'), [])
})

test('buildDailySeries: last cumulative equals the period total', () => {
  const rows = [{ date: '2026-12-01', kg: 1.5 }, { date: '2026-12-02', kg: 2.5 }]
  const s = buildDailySeries(rows, '2026-12-01', '2026-12-02')
  assert.equal(s[s.length - 1].cumulativeKg, 4)
})

test('formatUzDay', () => {
  assert.equal(formatUzDay('2026-08-15'), '15-avg')
  assert.equal(formatUzDay('2026-12-01'), '1-dek')
  assert.equal(formatUzDay('2026-01-09'), '9-yan')
})

test('axisTicks + formatAxisKg', () => {
  assert.deepEqual(axisTicks(114675).map(formatAxisKg), ['0', '25k', '50k', '75k', '100k', '125k'])
  assert.deepEqual(axisTicks(0), [0])
  assert.equal(formatAxisKg(2500), '2.5k')
  assert.equal(formatAxisKg(800), '800')
})

test('labelIndices: all days when there is room, multiples of 5 when tight', () => {
  const pts = buildDailySeries([], '2026-08-01', '2026-08-31')
  assert.equal(labelIndices(pts, 60).length, 31)
  const tight = labelIndices(pts, 12).map((i) => pts[i].date.slice(8))
  assert.deepEqual(tight, ['01', '05', '10', '15', '20', '25', '30'])
})
