# 0260 — Cash-outs (IMIR, MED TORG, payroll account) reallocated to the kassa book

2026-12-02, owner. Data correction on the live finance tables; no code or
schema change.

## Why

The Aug–Nov import (0254) recorded bank payments to IMIR-TRADE ("Ichimlik
suvi"), MED TORG and the payroll cash account as expenses. In reality those
were **cash-outs**: the bank paid the firm, the firm returned cash (minus a
commission, ~8%), and that cash went into the factory kassa, where it was
spent. The app had **no kassa entries at all**.

## Sources and reconciliation

Two owner files: `aug-okt_Batu_xarajatlar.xlsx` (cash-outs + secondary
spending) and `Factory_kassa_tushumdan_tushumgacha_2026.xlsx` (kassa book,
receipt-to-receipt blocks). They agree **line by line**: 16 receipts =
1,617,811,000; 113 payments = 1,572,323,828. Each cash-out = cash into kassa
+ commission (99,814,000 in total). The kassa book's end balance, 45,487,172,
equals the owner's real count: 44,827,172 today plus the 660,000 spent on
01.12.

## Owner decisions (2026-12-02)

1. The 14.08 cash-outs, IMIR 60M and payroll 50.8M, are not in the kassa
   book; they were spent directly on July costs.
   - IMIR 60M becomes 4.8M commission (8%, August) + 55.2M "Iyul naqd
     xarajatlari (tafsilotsiz)".
   - The July payroll 50.8M is unchanged.
2. MED TORG 93,767,830 (16.10) + 43,000,000 (20.10) are **one company
   property-tax payment**. Both rows stay as expenses, recategorized to
   "Mol-mulk solig'i".
3. "ПРИХОД НОМДАНАК" (37.5M) is **income**: a kassa cash-in under customer
   "Номданак", counted in its month.
4. The Xikmatov/Axmedov deposits (202,341,000) were **loans**, fully repaid
   10–11.11. Both legs are transfers through the new inactive external
   account "Qarzlar (Xikmatov, Axmedov)". **Dividends** (267,827,386) go to
   "Egasiga to'lovlar (dividend)" and are not a company expense.
5. The furniture (42,341,000, August) is a company expense.
6. 01.12.2026: 660,000 "ОПЛАТА ЗА РАЗГРУЗКИ КУРАГА ИСФАРА 11 ТН" from
   kassa, category "Наёмные грузчики", December.

## Applied (batch `kassa-2026-12-02`)

**Voided (13 expenses), each with an audit_log 'void':**
- IMIR: 60M, 220M, 320M, 500M, 170M;
- MED TORG: 37M, 19M, 1.5M, 45M;
- payroll cash account: 47,564,000 + 12,505,285, 48,215,000, 56,998,000.

**Also voided (3 transfers):** the bank inflows 21M (04.08), 40M (21.08)
and 13.6M (14.09), which had been labelled "Qarz qaytarildi — Axmedov". They
were cash moved from kassa into the bank, and are now kassa → bank transfers.

**Added: 115 expenses.**
- 7 cashing commissions, plus the 285 so'm rounding on 16.09 (bank
  60,069,285 against kassa 60,069,000).
- The 55.2M July cash.
- The 105 kassa-book expenses, each with its category (Russian modda names;
  "ЗАРАБОТНАЯ ПЛАТА" and "АВАНС" map to "Зарплата", "ПРОЧИЕ" to "Прочее",
  "ХОЗ. И ЧИСТЯЩЕЕ" to "Хоз. Расходы") and its "qaysi oy uchun".
- The December 660,000.

**Added: 21 transfers.**
- 9 bank → kassa, at the bank dates, so the bank balance is unchanged at
  every date.
- 4 loans in.
- 3 kassa → bank.
- 3 loan repayments.
- 2 dividends.

**Added: 5 cash-ins.**
- 4 Номданак.
- 1 "Kassa farqi" of 2,000: on 10.11 the bank released 56,998,000 and kassa
  counted 57,000,000.

## Verification (live, after commit)

**Balances:**

| Account | Date | Before | After |
|---|---|---|---|
| Bank | 31.07 | 1,272,416 | 1,272,416 |
| Bank | 31.08 | 993,403 | 993,403 |
| Bank | 30.09 | 2,727,568 | 2,727,568 |
| Bank | 31.10 | 451,367 | 451,367 |
| Bank | 30.11 / 02.12 | 8,479,103 | 8,479,103 |
| Kassa | 30.11 | — | 45,487,172 |
| Kassa | 02.12 | — | **44,827,172**, the owner's real count |

Gaz and elektr balances are unchanged.

**P&L (tushum / xarajat):**

| Month | Tushum | Xarajat |
|---|---|---|
| July | 0 | 121.1M |
| August | 781.9M | 470.6M |
| September | 812.5M | 852.2M |
| October | 867.0M | 601.7M (was 1,081.4M) |
| November | 8.0M | 107.5M |

## Notes

- The kassa balance is **negative between 14.09 and 11.10** (e.g. −36.7M on
  30.09). The book dates some 14.09 payments before the cash that funded
  them arrived; the ending balance matches reality.
- The 2,000 "Kassa farqi" counts as November tushum.
- **Undo:** void everything with `import_batch = 'kassa-2026-12-02'` and
  un-void the 13 expenses and 3 transfers whose `void_reason` contains it.
