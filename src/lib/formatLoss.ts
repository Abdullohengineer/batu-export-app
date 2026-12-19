// Shared loss-display formatting (2026-08-29, Prompt 6). Before this, every
// screen that rendered a signed wash-process loss figure did its own sign
// handling -- some correct (SerialPassportModal's cycle.lossKg), most not
// (YieldTable/YieldTab/ClientHisobotTab/ClientSerialSummaryModal/RahbarHome/
// ClientReportTab all rendered a native negative number, e.g. "-50 kg", on a
// surplus cycle instead of "+50 kg"). One helper now, so the convention is
// enforced in one place instead of re-derived (and re-broken) per screen.
//
// Sign convention (revised 2026-12-19, decision 0262): the underlying
// signedKg/signedPct is still sent − received (migration 0086) -- positive
// = real loss, negative = surplus -- and every SQL function keeps returning
// it that way. Only the DISPLAY flips it, here and nowhere else:
//   loss    (signed > 0) -> "-980 kg", red
//   surplus (signed < 0) -> "+30 kg",  green
//   zero                 -> "0 kg",    no sign, neutral
// Totals must be summed on the raw signed values first and formatted once
// (a month with 300 kg surplus and 980 kg loss: raw 680 -> "-680 kg").
// `unit` defaults to 'kg' (every internal, Uzbek-labelled screen); the
// client-portal screens pass 'кг' so the unit matches the rest of the row.
export function formatLossKg(signedKg: number, unit = 'kg'): string {
  const n = Math.round(signedKg)
  if (n > 0) return `-${n.toLocaleString()} ${unit}`
  if (n < 0) return `+${Math.abs(n).toLocaleString()} ${unit}`
  return `0 ${unit}`
}

// Same convention, percent -- no rounding applied here (callers already pass
// a figure rounded to whatever precision they intend, e.g. SQL's
// round(..., 1) on yield_rows.loss_pct); this only decides the sign/prefix.
export function formatLossPct(signedPct: number): string {
  if (signedPct > 0) return `-${signedPct}%`
  if (signedPct < 0) return `+${Math.abs(signedPct)}%`
  return '0%'
}

// Display value for exports (Excel/CSV): the same flipped sign as the
// screen, kept numeric so the cell stays summable. null/undefined -> ''.
export function lossExportValue(signedKg: number | null | undefined): number | '' {
  if (signedKg === null || signedKg === undefined) return ''
  const v = -signedKg
  return v === 0 ? 0 : v
}

// Tailwind text colour for a signed loss figure: red for a loss, green for
// a surplus, '' (inherit) for zero. Pair it with formatLossKg/formatLossPct.
export function lossToneClass(signed: number | null | undefined): string {
  if (signed === null || signed === undefined) return ''
  if (Math.round(signed * 10) > 0) return 'text-red-600 dark:text-red-400'
  if (Math.round(signed * 10) < 0) return 'text-emerald-600 dark:text-emerald-400'
  return ''
}

// Legend text for column headers / notes.
export const LOSS_SIGN_LEGEND = "\"-\" = yo'qotish, \"+\" = ortiqcha"

// Realized-vs-unrealized loss split (2026-08-29, Prompt 10, see DECISIONS.md
// "Serial close-out (Yakunlash) + realized-vs-unrealized loss"). Before
// this, "Moykada" (sent - received, floored) and "Yo'qotish" (sent -
// received, signed) were the SAME gap read two different ways at once --
// correct under 0086's "no serial ever closes" model (every gap was
// genuinely still in-process, `lossKg` on an open serial was never anything
// but a to-date snapshot), but conflated once Yakunlash reintroduces a real
// closure event: an OPEN serial's gap is still-in-process (Moykada, not a
// loss yet); a CLOSED serial's gap is booked loss (Yo'qotish), and Moykada
// reads exactly 0 -- the material isn't "still in Moyka" once its serial
// has been declared done.
//
// This is the canonical TS-side split for the few screens that already hold
// raw sent/received/closedAt from useMoykaOutput (OmborTayyorTab's Window 2,
// OmborMoykaTab's Window 2). Every SQL-sourced payload (passport, Hisobot,
// Yield, client report, Rahbar) gets pre-split fields computed by the
// identical rule server-side (wash_cycles.closed_at gated, same two
// branches) -- this helper is not re-called there, there is nothing left
// for it to compute once the fields already arrive split.
export interface LossDisplay {
  moykadaKg: number
  yoqotishKg: number | null
  isRealized: boolean
}

export function computeLossDisplay(sent: number, received: number, closedAt: string | null): LossDisplay {
  if (closedAt === null) {
    return { moykadaKg: Math.max(0, sent - received), yoqotishKg: null, isRealized: false }
  }
  return { moykadaKg: 0, yoqotishKg: sent - received, isRealized: true }
}

// Rezka twin of computeLossDisplay (2026-09-23, Rezka Prompt 1 -- SPEC.md
// "Rezka"). Signed on BOTH branches: Rezka has no floor anywhere, because
// output > input (a gain) is a normal outcome, never an error, and must
// never be clamped to 0. Open cycle: rezkadaKg = sent - received, negative
// while more has come back than was sent; closed: the same gap is booked as
// yoqotishKg, negative = gain. A separate function, not a flag on
// computeLossDisplay, so the Moyka path's unrealized floor can never be
// switched off by accident.
export interface RezkaLossDisplay {
  rezkadaKg: number
  yoqotishKg: number | null
  isRealized: boolean
}

export function computeRezkaLossDisplay(sent: number, received: number, closedAt: string | null): RezkaLossDisplay {
  if (closedAt === null) {
    return { rezkadaKg: sent - received, yoqotishKg: null, isRealized: false }
  }
  return { rezkadaKg: 0, yoqotishKg: sent - received, isRealized: true }
}
