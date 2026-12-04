# 0261 — IMIR-TRADE fees recorded as water payments

2026-12-04, owner. Data correction on live finance rows; no code or schema
change. Follows 0260.

## Change

The owner asked for the IMIR-TRADE fees from 0260 to be recorded as
**payment for drinking water**, and for the separate fee category to
disappear completely from the app.

| Rows | Category | Note |
|---|---|---|
| IMIR-TRADE: 4,800,000 (14.08), 15,600,000 (16.09), 25,600,000 (13.10), 41,932,000 (09.11), 13,600,000 (13.11) | **Ichimlik suvi** | "Ichimlik suvi uchun to'lov — IMIR-TRADE GROUP, <sana>" |
| MED TORG: 652,000 (12.10), 2,430,000 (15.10) | **MED TORG** (their original category) | "MED TORG to'lovi, <sana>" |
| Rounding 285 so'm (16.09) | **Bank xizmatlari** | note unchanged |

- The emptied fee category is renamed "Ichimlik suvi (birlashtirildi)" and
  deactivated, so it is hidden from every list and picker. It has 0 rows.
- The audit_log 'edit' rows store the old category **id only**; the old
  note text is deliberately not copied, per the owner's request.

## Verification (live)

- In one transaction, guarded so it would abort itself: monthly expense
  totals and account balances are unchanged, since only categories and
  notes moved.
- The old phrase has 0 occurrences across categories, notes, void reasons,
  counterparties, accounts, recurring expenses, obligations and audit_log.
- **Ichimlik suvi now holds:** August 4.8M, September 15.6M, October 25.6M,
  November 55.532M.
- The repository had no occurrence of the phrase (`git grep`).
