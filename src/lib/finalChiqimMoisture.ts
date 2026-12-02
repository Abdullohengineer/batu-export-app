// The serial's FINAL (CHIQIM) moisture -- the rule the serial passport uses
// (get_serial_passport_core.cycle_lab): the serial's latest wash cycle by
// cycle_no, and that cycle's latest scope='chiqim' result by created_at.
// Results are matched by wash_cycle_id, never parent_serial: a Laborator
// correction is inserted with wash_cycle_id only (decision 0259).

export interface CycleRef {
  id: string
  serial: string
  cycle_no: number
}

export interface ChiqimResultRef {
  wash_cycle_id: string
  moisture_pct: number | string | null
  created_at: string
}

/** serial → latest wash cycle id */
export function latestCycleBySerial(cycles: CycleRef[]): Map<string, string> {
  const best = new Map<string, CycleRef>()
  for (const c of cycles) {
    const cur = best.get(c.serial)
    if (!cur || c.cycle_no > cur.cycle_no) best.set(c.serial, c)
  }
  return new Map([...best].map(([s, c]) => [s, c.id]))
}

/** serial → final moisture % (absent when the latest cycle has no CHIQIM result yet) */
export function finalChiqimMoisture(cycles: CycleRef[], results: ChiqimResultRef[]): Map<string, number | null> {
  const latestResult = new Map<string, ChiqimResultRef>()
  for (const r of results) {
    const cur = latestResult.get(r.wash_cycle_id)
    if (!cur || r.created_at > cur.created_at) latestResult.set(r.wash_cycle_id, r)
  }
  const out = new Map<string, number | null>()
  for (const [serial, cycleId] of latestCycleBySerial(cycles)) {
    const r = latestResult.get(cycleId)
    if (r) out.set(serial, r.moisture_pct === null ? null : Number(r.moisture_pct))
  }
  return out
}
