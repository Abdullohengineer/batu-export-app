/// <reference types="node" />
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatLossKg, formatLossPct, lossToneClass, lossExportValue, computeLossDisplay, computeRezkaLossDisplay } from './formatLoss.ts'

test('formatLossKg: real loss (positive signed) renders with a minus sign', () => {
  assert.equal(formatLossKg(980), '-980 kg')
})

test('formatLossKg: surplus (negative signed) renders with a plus sign', () => {
  assert.equal(formatLossKg(-30), '+30 kg')
})

test('formatLossKg: zero renders "0 kg", no sign', () => {
  assert.equal(formatLossKg(0), '0 kg')
  assert.equal(formatLossKg(-0.2), '0 kg')
})

test('formatLossKg: rounds to whole kg', () => {
  assert.equal(formatLossKg(49.6), '-50 kg')
  assert.equal(formatLossKg(-49.6), '+50 kg')
})

test('formatLossKg: custom unit (client-portal Cyrillic labelling)', () => {
  assert.equal(formatLossKg(50, 'кг'), '-50 кг')
  assert.equal(formatLossKg(-50, 'кг'), '+50 кг')
  assert.equal(formatLossKg(0, 'кг'), '0 кг')
})

test('formatLossKg: totals are summed signed, then formatted once', () => {
  // +300 surplus and 980 loss -> raw 680 -> "-680 kg"
  assert.equal(formatLossKg(-300 + 980), '-680 kg')
})

test('formatLossPct: loss renders with minus, surplus with plus, zero bare', () => {
  assert.equal(formatLossPct(4.5), '-4.5%')
  assert.equal(formatLossPct(-4.5), '+4.5%')
  assert.equal(formatLossPct(0), '0%')
})

test('lossToneClass: red for loss, green for surplus, none for zero', () => {
  assert.match(lossToneClass(980), /red/)
  assert.match(lossToneClass(-30), /emerald/)
  assert.equal(lossToneClass(0), '')
  assert.equal(lossToneClass(null), '')
})

test('lossExportValue: flips the sign, keeps it numeric, blank for null', () => {
  assert.equal(lossExportValue(980), -980)
  assert.equal(lossExportValue(-30), 30)
  assert.equal(lossExportValue(0), 0)
  assert.equal(lossExportValue(null), '')
})

// computeLossDisplay (2026-08-29, Prompt 10, see DECISIONS.md "Serial
// close-out (Yakunlash) + realized-vs-unrealized loss").
test('computeLossDisplay: open serial (closedAt null) — gap is Moykada, Yo\'qotish unrealized (null)', () => {
  assert.deepEqual(computeLossDisplay(1000, 400, null), { moykadaKg: 600, yoqotishKg: null, isRealized: false })
})

test('computeLossDisplay: open serial, fully received — Moykada floors at 0, still unrealized', () => {
  assert.deepEqual(computeLossDisplay(1000, 1000, null), { moykadaKg: 0, yoqotishKg: null, isRealized: false })
})

test('computeLossDisplay: open serial, over-received — Moykada floors at 0 (never negative), still unrealized', () => {
  assert.deepEqual(computeLossDisplay(1000, 1200, null), { moykadaKg: 0, yoqotishKg: null, isRealized: false })
})

test('computeLossDisplay: closed serial with a residual — Moykada 0, Yo\'qotish is the signed gap, realized', () => {
  assert.deepEqual(computeLossDisplay(1000, 900, '2026-08-29T00:00:00Z'), { moykadaKg: 0, yoqotishKg: 100, isRealized: true })
})

test('computeLossDisplay: closed serial with a surplus — Yo\'qotish is negative (a gain), realized', () => {
  assert.deepEqual(computeLossDisplay(1000, 1050, '2026-08-29T00:00:00Z'), { moykadaKg: 0, yoqotishKg: -50, isRealized: true })
})

test('computeLossDisplay: closed serial, exact match — Yo\'qotish is exactly 0, realized', () => {
  assert.deepEqual(computeLossDisplay(1000, 1000, '2026-08-29T00:00:00Z'), { moykadaKg: 0, yoqotishKg: 0, isRealized: true })
})

test('computeRezkaLossDisplay: open cycle, gain (30 received vs 25 sent) is signed -5, never clamped', () => {
  assert.deepEqual(computeRezkaLossDisplay(25, 30, null), { rezkadaKg: -5, yoqotishKg: null, isRealized: false })
})

test('computeRezkaLossDisplay: open cycle, ordinary in-process balance', () => {
  assert.deepEqual(computeRezkaLossDisplay(25, 20, null), { rezkadaKg: 5, yoqotishKg: null, isRealized: false })
})

test('computeRezkaLossDisplay: closed cycle books the signed gap as yoqotish (gain stays negative)', () => {
  assert.deepEqual(computeRezkaLossDisplay(25, 30, '2026-09-23T00:00:00Z'), { rezkadaKg: 0, yoqotishKg: -5, isRealized: true })
})

test('computeLossDisplay (Moyka) is unchanged: open-cycle gain still floors Moykada at 0', () => {
  assert.deepEqual(computeLossDisplay(25, 30, null), { moykadaKg: 0, yoqotishKg: null, isRealized: false })
})
