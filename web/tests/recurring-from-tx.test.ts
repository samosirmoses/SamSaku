import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { RecurringBill } from "../lib/domain";
import { billDraftFromTx, dueDayFor, findMatchingBill, nextDueFrom } from "../features/transactions/recurringFromTx";

describe("recurringFromTx", () => {
    it("menghitung jatuh tempo berikutnya dengan clamp akhir bulan", () => {
        assert.equal(nextDueFrom("2026-01-31", "monthly"), "2026-02-28");
        assert.equal(nextDueFrom("2026-12-15", "monthly"), "2027-01-15");
        assert.equal(nextDueFrom("2028-02-29", "yearly"), "2029-02-28");
        assert.equal(nextDueFrom("2026-12-28", "weekly"), "2027-01-04");
    });

    it("due_day mingguan memakai 1=Senin..7=Minggu", () => {
        assert.equal(dueDayFor("2026-12-07", "weekly"), 1); // Senin
        assert.equal(dueDayFor("2026-12-06", "weekly"), 7); // Minggu
        assert.equal(dueDayFor("2026-12-06", "monthly"), 6);
    });

    it("membuat draf tagihan dari transaksi", () => {
        const draft = billDraftFromTx({ description: " Internet WiFi ", amount: 350000, date: "2026-12-05", account_id: "a1", category_id: "c1" });
        assert.equal(draft.name, "Internet WiFi");
        assert.equal(draft.next_due_date, "2027-01-05");
        assert.equal(draft.due_day, 5);
        assert.equal(draft.frequency, "monthly");
        assert.equal(draft.account_id, "a1");
        const fallback = billDraftFromTx({ description: "", amount: 1, date: "2026-12-05", category_name: "Listrik" });
        assert.equal(fallback.name, "Listrik");
    });

    it("mendeteksi tagihan aktif dengan nama sama", () => {
        const bills = [
            { name: "Internet  wifi", active: true },
            { name: "Netflix", active: false },
        ] as unknown as RecurringBill[];
        assert.equal(findMatchingBill(bills, { description: "internet wifi", amount: 1 })?.name, "Internet  wifi");
        assert.equal(findMatchingBill(bills, { description: "Netflix", amount: 1 }), null);
        assert.equal(findMatchingBill(bills, { description: "", amount: 1 }), null);
    });
});
