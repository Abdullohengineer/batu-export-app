# 0264 — IMIR-TRADE December cash-out split; neutral kassa transfer labels

2026-12-27, owner. Data correction on live finance rows; no code or schema
change. Follows 0260 and 0261.

## What was wrong
The owner reported that the IMIR labels from #198 (0260) and #199 (0261)
looked unfixed. Both earlier corrections were still intact:
- the 13 voided cash-outs are still voided;
- the five IMIR fees are still in "Ichimlik suvi";
- the fee category is still hidden.

Two other things were visible:

1. **A new 410,000,000 cash-out.** On 2026-12-11 the buxgalter entered it as
   one expense: IMIR-TRADE GROUP, dated 09.12, category "Ichimlik suvi",
   period November, from the bank, no note. This is the same pattern 0260
   corrected, so December showed a 410M drinking-water cost and the kassa
   received none of the cash.
2. **Old transfer labels.** Four bank → kassa transfers from 0260 were
   labelled "Naqdlashtirish: IMIR → kassa …". 0261 had not covered
   transfers.

Note for future checks: an expense is voided when `voided_at` is set.
`status` stays `confirmed` (see `financeBalances.ts`). A query on `status`
alone shows voided rows as live.

## Owner decisions
- **Split the 410M like 0260/0261:** 8% stays as the water payment, and the
  rest goes to the kassa.
- **Rename the 4 IMIR transfer labels** to neutral text.

## Applied (batch `kassa-2026-12-27`, one transaction)

**Voided:** the 410,000,000 expense, with an audit_log 'void'.

**Added:**
- an expense of **32,800,000**: "Ichimlik suvi", IMIR-TRADE GROUP, bank,
  09.12, period December, note "Ichimlik suvi uchun to'lov — IMIR-TRADE
  GROUP, 09.12.2026";
- a transfer of **377,200,000** from bank to kassa, 09.12, "Bankdan kassaga
  — 377,200,000".

**Relabelled:** the 16.09, 13.10, 09.11 and 13.11 transfers now read
"Bankdan kassaga — <amount>". The audit 'edit' rows do not copy the old
text, as in 0261.

**Guards** (the transaction aborts itself if any fails):
- bank balance unchanged on 08.12, 09.12, 10.12 and 27.12;
- kassa +377,200,000;
- December expenses −377,200,000;
- no transfer note mentions IMIR.

A first attempt aborted on that last guard, because two MED TORG transfers
also say "Naqdlashtirish". They were outside the owner's request and are
unchanged.

## Result (live)

| | Before | After |
|---|---|---|
| December expenses | 772,439,775 | **395,239,775** |
| Bank balance | 6,752,962 | 6,752,962 |
| Kassa balance | 257,801,408 | **635,001,408** |

IMIR in "Ichimlik suvi" by month:

| Month | Amount |
|---|---|
| August | 4.8M |
| September | 15.6M |
| October | 25.6M |
| November | 55.532M |
| December | 32.8M |

## Flagged, not changed
- **Kassa balance:** 635M is far above the last real count (44.8M on
  02.12). December's cash spending is probably not entered against the
  kassa yet. The owner should compare it to the cash on hand.
- **Old labels elsewhere:**
  - MED TORG transfers 12.10 (56,848,000) and 15.10 (42,570,000) still read
    "Naqdlashtirish: MED TORG → kassa …";
  - the 55.2M July-cash note still reads "IMIR 14.08 naqdi …";
  - void reasons on the 13 rows voided in 0260 contain "Naqdlashtirish".
- **Process:** the buxgalter has no way to record a cash-out except as an
  expense. The next one will repeat this unless it is entered as a
  bank → kassa transfer plus a fee expense.

## Undo
Void the rows with `import_batch = 'kassa-2026-12-27'`, then un-void the
410M expense whose `void_reason` contains that batch.
