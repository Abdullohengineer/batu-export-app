import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'
import { run } from './rpc'
import { queryKeys } from './queryClient'
import { finalChiqimMoisture, latestCycleBySerial, type ChiqimResultRef, type CycleRef } from './finalChiqimMoisture'

// CHIQIM request detail (Hisobot "So'rov tafsilotlarini ko'rish") and the
// client's Производство moisture columns: partiya number, incoming (KIRIM)
// and final (CHIQIM) moisture per serial.
//   - partiyaNo: kirim_lines.partiya_no (per serial, SPEC "Partiya raqami").
//   - kirimMoisturePct: the serial's latest scope='kirim' reading
//     (parent_serial is always set on KIRIM results).
//   - chiqimMoisturePct: SAME RULE AS THE SERIAL PASSPORT
//     (get_serial_passport_core.cycle_lab): the serial's LATEST wash cycle
//     (highest cycle_no), and that cycle's latest scope='chiqim' result by
//     created_at.
//     Fixed 2026-11-30 (docs/decisions/0259): this used to pick the latest
//     CHIQIM row by parent_serial. A Laborator correction inserts its
//     superseding row with wash_cycle_id only (parent_serial NULL), so the
//     corrected value was invisible here and the stale original showed --
//     9 serials disagreed with the passport. CHIQIM results are keyed by
//     wash cycle everywhere else in the app (useLaboratorChiqim, labVerdict,
//     the passport); this now does the same.
export interface SerialPartiyaMoisture {
  partiyaNo: number | null
  kirimMoisturePct: number | null
  chiqimMoisturePct: number | null
}

export function useSerialPartiyaMoisture(serials: string[]) {
  const unique = [...new Set(serials.filter(Boolean))]
  const { data } = useQuery({
    queryKey: queryKeys.serialPartiyaMoisture(unique),
    enabled: unique.length > 0,
    queryFn: async ({ signal }) => {
      const [lines, kirimLabs, cycles] = await Promise.all([
        run(supabase.from('kirim_lines').select('serial, partiya_no').in('serial', unique).abortSignal(signal)),
        run(
          supabase
            .from('lab_results')
            .select('parent_serial, moisture_pct, created_at')
            .eq('scope', 'kirim')
            .in('parent_serial', unique)
            .order('created_at', { ascending: false })
            .abortSignal(signal),
        ),
        run(supabase.from('wash_cycles').select('id, serial, cycle_no').in('serial', unique).abortSignal(signal)),
      ])
      const out = new Map<string, SerialPartiyaMoisture>()
      for (const s of unique) out.set(s, { partiyaNo: null, kirimMoisturePct: null, chiqimMoisturePct: null })
      for (const l of (lines as { serial: string; partiya_no: number | null }[] | null) ?? []) {
        out.get(l.serial)!.partiyaNo = l.partiya_no
      }
      // KIRIM: rows arrive newest first -- keep the first per serial.
      const seenKirim = new Set<string>()
      for (const r of (kirimLabs as { parent_serial: string; moisture_pct: number | null }[] | null) ?? []) {
        if (seenKirim.has(r.parent_serial)) continue
        seenKirim.add(r.parent_serial)
        out.get(r.parent_serial)!.kirimMoisturePct = r.moisture_pct === null ? null : Number(r.moisture_pct)
      }
      // CHIQIM: the passport's rule -- latest wash cycle, its latest result (finalChiqimMoisture).
      const cycleRows = (cycles as CycleRef[] | null) ?? []
      const cycleIds = [...latestCycleBySerial(cycleRows).values()]
      if (cycleIds.length > 0) {
        const chiqimLabs = (await run(
          supabase
            .from('lab_results')
            .select('wash_cycle_id, moisture_pct, created_at')
            .eq('scope', 'chiqim')
            .in('wash_cycle_id', cycleIds)
            .abortSignal(signal),
        )) as ChiqimResultRef[] | null
        for (const [serial, pct] of finalChiqimMoisture(cycleRows, chiqimLabs ?? [])) out.get(serial)!.chiqimMoisturePct = pct
      }
      return out
    },
  })
  return data ?? new Map<string, SerialPartiyaMoisture>()
}
