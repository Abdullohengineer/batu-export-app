/// <reference types="node" />
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { finalChiqimMoisture, latestCycleBySerial } from './finalChiqimMoisture.ts'

test('a correction (wash_cycle_id only, newer) beats the original — the 021126-001 case', () => {
  const cycles = [{ id: 'wc1', serial: '021126-001', cycle_no: 1 }]
  const results = [
    { wash_cycle_id: 'wc1', moisture_pct: '23', created_at: '2026-11-11T13:42:20Z' }, // original (had parent_serial)
    { wash_cycle_id: 'wc1', moisture_pct: '22.5', created_at: '2026-11-21T09:50:52Z' }, // correction (parent_serial NULL)
  ]
  assert.equal(finalChiqimMoisture(cycles, results).get('021126-001'), 22.5)
})

test('the latest wash cycle wins even if an older cycle was re-tested later', () => {
  const cycles = [
    { id: 'c1', serial: 'S', cycle_no: 1 },
    { id: 'c2', serial: 'S', cycle_no: 2 },
  ]
  const results = [
    { wash_cycle_id: 'c2', moisture_pct: 19, created_at: '2026-10-05T00:00:00Z' },
    { wash_cycle_id: 'c1', moisture_pct: 24, created_at: '2026-10-09T00:00:00Z' }, // later entry, but for the old cycle
  ]
  assert.equal(latestCycleBySerial(cycles).get('S'), 'c2')
  assert.equal(finalChiqimMoisture(cycles, results).get('S'), 19)
})

test('no CHIQIM result on the latest cycle yet → absent (shown as —)', () => {
  const cycles = [
    { id: 'c1', serial: 'S', cycle_no: 1 },
    { id: 'c2', serial: 'S', cycle_no: 2 },
  ]
  const results = [{ wash_cycle_id: 'c1', moisture_pct: 24, created_at: '2026-10-01T00:00:00Z' }]
  assert.equal(finalChiqimMoisture(cycles, results).has('S'), false)
})
