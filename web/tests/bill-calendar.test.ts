import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { RecurringBill } from "../lib/domain";
import { buildBillDays, showsPaidStamp } from "../features/bills/billGroups";

function bill(over: Partial<RecurringBill>): RecurringBill {
    return {
        id: "b1",
        name: "Internet",
        amount: 350000,
        frequency: "monthly",
        next_due_date: "2026-12-15",
        days_until_due: 2,
        active: true,
        status: "upcoming",
        ...over,
    } as RecurringBill;
}

describe("Pita kalender tagihan dan cap Lunas", () => {
    it("membuat 30 hari mulai hari ini dan menaruh tagihan terlambat di hari ini", () => {
        const days = buildBillDays(
            [
                bill({ id: "a", next_due_date: "2026-12-15", days_until_due: 2 }),
                bill({ id: "b", next_due_date: "2026-12-10", days_until_due: -3, amount: 50000 }),
                bill({ id: "c", next_due_date: "2026-12-15", days_until_due: 2, amount: 49000 }),
                bill({ id: "d", next_due_date: "2027-02-01", days_until_due: 50 }),
                bill({ id: "e", active: false }),
            ],
            "2026-12-13",
        );
        assert.equal(days.length, 30);
        assert.equal(days[0].iso, "2026-12-13");
        assert.deepEqual(days[0].bills.map(b => b.id), ["b"]);
        assert.deepEqual(days[2].bills.map(b => b.id), ["a", "c"]);
        assert.equal(days[2].total, 399000);
        assert.equal(days[19].iso, "2027-01-01");
        assert.equal(days[19].monthStart, true);
        assert.equal(days.flatMap(d => d.bills).length, 3);
    });

    it("memberi cap Lunas hanya pada cicilan selesai atau tagihan yang baru dilunasi", () => {
        assert.equal(showsPaidStamp(bill({ status: "completed", active: false }), "inactive", "2026-12-13"), true);
        assert.equal(showsPaidStamp(bill({ last_paid_date: "2026-12-15" }), "later", "2026-12-13"), true);
        assert.equal(showsPaidStamp(bill({ last_paid_date: "2026-11-01" }), "later", "2026-12-13"), false);
        assert.equal(showsPaidStamp(bill({ paid_cycle_count: 1 }), "later", "2026-12-13"), true);
        assert.equal(showsPaidStamp(bill({ last_paid_date: "2026-12-10" }), "week", "2026-12-13"), false);
    });
});
