# 0262 — Monthly Moyka opening, monthly result, signed loss display (2026-12-19)

## Request
1. Passport (`get_serial_passport_core`): exclude `consumed` pallets from
   `finished_returned_total` (and from lossKg / inMoykaKg), as well as
   `bekor_qilindi` and `storage_loss`. Six consumed pallets duplicate the kg
   of their Dec-10 twins. **Condition:** older serials with consumed pallets
   must keep the loss they show today in the closed-cycle report;
   otherwise report back instead of applying.
2. Hisobot, month selected: per serial show opening Moyka, sent in month,
   output in month, and result = opening + sent − output. Closed cycle keeps
   the booked loss.
3. Display-only sign flip: loss "-980 kg" in red, surplus "+30 kg" in green,
   zero "0 kg". SQL return values unchanged. One shared helper. Totals summed
   signed.

## Part 1 — held back (condition not met)
There are 34 consumed pallets, not 6. The older ones (mostly KN pallets from
Sep–Oct) are real Moyka output: today's closed-cycle loss
(`kirim_line_loss_asof` → `client_calibre_split`) and the passport's lossKg
both count them. Excluding every consumed pallet would change the booked
loss of 9 closed serials:

| Serial | Loss today | Consumed kg | Loss if excluded |
|---|---|---|---|
| 040926-002 | 330 | 1,020 | 1,350 |
| 140926-001 | 154 | 3,480 | 3,634 |
| 170926-001 | 360 | 5,320 | 5,680 |
| 210826-002 | 562 | 2,890 | 3,452 |
| 221026-002 | −391 | 10 | −381 |
| 260826-001 | −330 | 1,740 | 1,410 |
| 280926-001 | −509 | 910 | 401 |
| 290726-068 | 52 | 40 | 92 |
| 310826-001 | −340 | 1,640 | 1,300 |

So `get_serial_passport_core` is **not** changed. For the six December
serials the visible passport figure would not change anyway: all six are
open and their Moykada is 0 both with and without the consumed pallets.
A narrower rule (e.g. exclude only consumed pallets that have a twin) needs
the owner's decision.

Note for later: once those six serials close, `kirim_line_loss_asof` will
count the consumed duplicate **and** its twin, so the booked loss will be
understated by the duplicate kg (e.g. 291026-002 by 170 kg). This needs the
same owner decision.

## Part 2 — migration 0171
- `kirim_line_report_bundle_set`: two columns appended. Existing columns
  are unchanged.
  - `moyka_opening_kg`: sends before `p_from` minus output before `p_from`,
    on the serial's active wash cycle (the latest opened on or before
    `p_to`). Output excludes consumed, voided, storage-loss and mint-source
    pallets. NULL with no active cycle, or if it closed before `p_from`.
  - `moyka_result`:
    - a cycle closed in the period: `loss_range`, as before;
    - a cycle open at `p_to` with result ≤ 0: opening + sent − output (0 or
      surplus);
    - otherwise NULL.
- `report_page_enrich`: `state_yoqotish` ← `moyka_result`;
  `state_moyka_opening` appended.
- `report_totals_impl`: `state_yoqotish` = signed sum of `moyka_result`.
  The signature is unchanged.
- Untouched: `kirim_line_loss_asof`, `kirim_line_loss_range`,
  `client_calibre_split`, `get_serial_passport_core`, `report_totals`, and
  the singular `kirim_line_report_bundle`.

### Interpretations
- **"Closed cycle uses kirim_line_loss_asof as today."** The Hisobot
  column today uses `loss_range` (loss recognised in the month the cycle
  closed), so that is what is kept. Showing `loss_asof` in every later month
  would count the same loss again in each month's total. For a cycle closed
  in the selected month the two are equal (011226-001: 980 = 980).
- **Open cycle with a positive gap.** That material is still in Moyka and
  already shows in the Moykada column, so the result column stays blank.
  This keeps the existing rule that a row never shows both Moykada and
  Yo'qotish. A result is shown when nothing is left in Moyka (0 or surplus).
- **Opening scope.** The opening is scoped to the active cycle rather than
  the serial's whole lifetime, so an earlier closed cycle's loss is not
  carried into a new cycle's opening. For single-cycle serials, which is all
  current data, the two are identical.
- **Edge case.** "Moykadan chiqgan" (period) still counts consumed pallets,
  as before, while the result excludes them. A consumed pallet received
  inside the selected month would make the visible columns differ from the
  result by that pallet. There is none in December.

### Dry run (rolled-back transaction, Dec 2026)
In the "Shown" column, a minus sign is a loss and a plus sign is a surplus.

| Serial | Opening | Sent | Output | Raw result | Shown |
|---|---|---|---|---|---|
| 291026-002 | 1,620 | 0 | 1,650 | −30 | +30 kg |
| 301026-001 | 362 | 0 | 370 | −8 | +8 kg |
| 091126-001 | 113 | 0 | 130 | −17 | +17 kg |
| 091126-002 | 95 | 0 | 140 | −45 | +45 kg |
| 111126-001 | 458 | 0 | 490 | −32 | +32 kg |
| 211126-001 | 180 | 9,520 | 9,700 | 0 | 0 kg |
| 211126-002 | 190 | 6,363 | 6,560 | −7 | +7 kg |
| 211126-003 | 200 | 6,440 | 6,690 | −50 | +50 kg |
| 011226-001 (closed 14.12) | 0 | 11,900 | 10,920 | 980 | -980 kg |

All nine match the owner's expected values.

## Part 3 — display
- `src/lib/formatLoss.ts`:
  - `formatLossKg` / `formatLossPct` now print a loss as "-X" and a surplus
    as "+X";
  - new `lossToneClass` (red/green), `lossExportValue` (sign-flipped,
    numeric) and `LOSS_SIGN_LEGEND`.
- Applied in:
  - Hisobot: the row cell, the totals chip and the Excel export;
  - client Prihod and Proizvodstvo tabs, and their export;
  - client report and its export;
  - Yield table, tab and export;
  - Serial passport;
  - Ombor Moyka/Rezka receive.
- Labels now read "Yo'qotish (-) / Ortiqcha (+)" (in Russian:
  "Потеря (-) / Излишек (+)").
- The previous convention (loss bare, surplus "+") came from 2026-08-29
  Prompt 6 and is superseded by this one.

## Applied live (2026-12-19)
Migration 0171 was applied with the owner's approval and re-checked through
`report_page_enrich`, the same call the Hisobot screen makes:
- **December:** all nine serials match the dry run.
- **Month totals** (raw, positive = loss) of `report_totals.state_yoqotish`:

  | Month | Raw total | Shown |
  |---|---|---|
  | Sep | 4,379 | "-4,379 kg" |
  | Oct | −4,737 | "+4,737 kg" |
  | Nov | 524 | "-524 kg" |
  | Dec | 791 | "-791 kg" |

  December is the 980 kg loss minus the 189 kg surplus of the 8 open serials.
- **Moykada and Yo'qotish:** no serial shows both in any month from Sep to
  Dec.
- **Older closed serials:** unchanged (140926-001 154, 210826-002 562,
  260826-001 −330, 170926-001 360).

## Follow-up: narrow passport fix (migration 0172, applied 2026-12-19)
The owner approved the narrow version of part 1: exclude only the six
duplicate consumed pallets.
- **Table:** a new `passport_duplicate_pallets` table lists the six, each
  with its Dec-10 twin. It has a `read_all` policy only; rows are written by
  migration.
- **Functions:** `finished_returned_total` skips the barcodes in that table,
  in both `get_serial_passport_rls` (the one the app calls through
  `get_serial_passport`) and `get_serial_passport_core` (no callers, kept in
  step). The migration patches only that one block in each function and
  fails if the block isn't found exactly once.
- **Unchanged:** every other consumed pallet, `kirim_line_loss_asof` and
  `client_calibre_split`.

Live check, passport "Qaytgan" (returned) kg:

| Serial | Sent | Returned before | Returned after | inMoykaKg | lossKg |
|---|---|---|---|---|---|
| 291026-002 | 4,500 | 4,700 | 4,530 | 0 | — (open) |
| 111126-001 | 6,338 | 6,770 | 6,370 | 0 | — (open) |
| 211126-001 | 9,700 | 9,880 | 9,700 | 0 | — (open) |
| 211126-002 | 6,553 | 6,750 | 6,560 | 0 | — (open) |
| 211126-003 | 6,640 | 6,890 | 6,690 | 0 | — (open) |
| 181126-002 | 600 | 1,200 | 600 | 0 | — (open) |
| 140926-001 | 8,744 | 8,590 | 8,590 | 0 | 154 (unchanged) |

- **Matches the monthly table.** Sent minus returned now gives the same
  result as the monthly table (−30, −32, 0, −7, −50).
- **inMoykaKg stays 0** for all six. The cycles are open, so lossKg is null
  by design. The surplus therefore isn't printed as a number in the
  passport; it shows only in the Hisobot result column.
- **Other closed serials unchanged:** 210826-002 562, 260826-001 −330,
  170926-001 360.
