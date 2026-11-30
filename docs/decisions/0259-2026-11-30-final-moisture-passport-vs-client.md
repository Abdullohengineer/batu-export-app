# 0259 — Final moisture: client Производство disagreed with the passport

2026-11-30, owner: "check why serials got a different final moisture % in the
passport vs the client's Производство view, and fix it."

## Finding

Two different rules picked a serial's final (CHIQIM) moisture:

- **Serial passport** (`get_serial_passport_core.cycle_lab`): the serial's
  **latest wash cycle** (highest `cycle_no`), then that cycle's latest
  `scope='chiqim'` result by `created_at`. Results are matched by
  **`wash_cycle_id`**.
- **Client Производство, its Excel export, and the Hisobot CHIQIM request
  detail** (`useSerialPartiyaMoisture`, added in 0250-era PRs #181/#185):
  the latest `scope='chiqim'` result by `created_at`, matched by
  **`parent_serial`**.

The Laborator correction path (`LaboratorChiqimTab` → edit a finished
CHIQIM result) inserts its superseding row with `wash_cycle_id` but **no
`parent_serial`**; the first-test path does set it. A corrected value was
therefore invisible to the client column, which kept showing the original.

**Live data:**
- 30 of 86 CHIQIM results have `parent_serial` NULL. All of them have a
  wash cycle, and none conflict with it.
- 9 serials disagreed. Each had its corrected value hidden:

| Serial | Passport (correction) | Client (stale original) |
|---|---|---|
| 021126-001 | 22.5 | 23 |
| 021126-002 | 22.5 | 24 |
| 051126-001 | 22 | 24 |
| 071126-001 | 23 | 25 |
| 110826-003 | 20 | 19.5 |
| 210826-001 | 21 | 20.5 |
| 220926-001 | 19 | 20 |
| 240926-001 | 20.5 | 20 |
| 300926-001 | 20.5 | 20 |

**The passport is the correct one.** It shows the latest result of the
latest wash cycle.

## Fix (reader only; no data or schema change)

- `useSerialPartiyaMoisture` now uses the passport's rule: the latest wash
  cycle, then its latest CHIQIM result, matched by `wash_cycle_id`.
- The rule lives in the pure function `src/lib/finalChiqimMoisture.ts`,
  with 3 unit tests:
  - the 021126-001 correction case;
  - "a later re-test of an OLD cycle doesn't win";
  - "the latest cycle with no result yet → —".
- Everywhere else, CHIQIM results were already matched by `wash_cycle_id`
  (the Laborator queue, `labVerdict`, the passport); this hook was the only
  `parent_serial` reader.
- Client access is unchanged and works:
  - `client_read_own_wash_cycles` lets clients read their own wash cycles;
  - `client_read_own_lab_results` already admits a result through
    `wash_cycle_id`.

## Verification (live, read-only)

The new rule was replayed for every serial with a wash cycle (61, of which
55 have a CHIQIM result) and compared with the passport's own query.

- **As a real Global Export client account: 0 mismatches.**
- **As staff: 0 mismatches.**
- Before the fix there were 9.

Build passes; 111/111 unit tests; oxlint clean; RPC check OK.

## Flagged, not changed

- **Corrections leave `parent_serial` NULL.** That's 30 rows, all linked by
  their wash cycle. Nothing reads CHIQIM by `parent_serial` any more, so it
  causes no wrong number today. If wanted, the cleanup is a one-line
  backfill from `wash_cycles.serial` plus setting `parent_serial` in the
  correction insert, ideally with an insert trigger so no other path can
  miss it.
- **`labVerdict.currentLabStatus` takes an arbitrary wash cycle** when a
  serial has several: it maps serial → cycle id without ordering by
  `cycle_no`, so the last row returned wins. This is pre-existing and
  separate from this bug. It can read the wrong cycle's verdict for
  re-washed serials, and is worth a check.
