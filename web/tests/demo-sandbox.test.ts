import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";

import { type Account, type AssetValuation, type Data, type RecurringBill, today } from "../lib/domain";
import { handleDemoRequest, resetDemoStore } from "../lib/demo";

function installMemoryBrowserStorage() {
    const store = new Map<string, string>();
    const storage: Storage = {
        get length() {
            return store.size;
        },
        clear() {
            store.clear();
        },
        getItem(key: string) {
            return store.has(key) ? store.get(key)! : null;
        },
        key(index: number) {
            return Array.from(store.keys())[index] ?? null;
        },
        removeItem(key: string) {
            store.delete(key);
        },
        setItem(key: string, value: string) {
            store.set(key, String(value));
        },
    };
    Object.defineProperty(globalThis, "localStorage", {
        value: storage,
        configurable: true,
        writable: true,
    });
    Object.defineProperty(globalThis, "window", {
        value: globalThis,
        configurable: true,
        writable: true,
    });
}

describe("demo sandbox store invariants", () => {
    beforeEach(() => {
        installMemoryBrowserStorage();
        resetDemoStore();
    });

    it("handles /accounts/:id/valuations CRUD without route shadowing", () => {
        const listBefore = handleDemoRequest("/accounts/rdpu/valuations") as AssetValuation[];
        assert.ok(Array.isArray(listBefore));
        const initialCount = listBefore.length;

        const created = handleDemoRequest("/accounts/rdpu/valuations", {
            method: "POST",
            body: JSON.stringify({
                valued_at: today(),
                market_value: 6_250_000,
                note: "Update NAB",
            }),
        }) as { valuation: AssetValuation; account: Account };
        assert.equal(created.valuation.market_value, 6_250_000);
        assert.equal(created.account.market_value, 6_250_000);

        const listAfter = handleDemoRequest("/accounts/rdpu/valuations") as AssetValuation[];
        assert.equal(listAfter.length, initialCount + 1);

        const boot = handleDemoRequest("/bootstrap") as Data;
        const rdpu = boot.accounts.find(a => a.id === "rdpu");
        assert.equal(rdpu?.market_value, 6_250_000);

        const deleted = handleDemoRequest(`/accounts/rdpu/valuations/${created.valuation.id}`, {
            method: "DELETE",
        });
        assert.equal(deleted, null);
        const listDeleted = handleDemoRequest("/accounts/rdpu/valuations") as AssetValuation[];
        assert.equal(listDeleted.length, initialCount);
    });

    it("preserves null opening_balance on POST /accounts", () => {
        const created = handleDemoRequest("/accounts", {
            method: "POST",
            body: JSON.stringify({
                code: "JAGO",
                name: "Bank Jago",
                kind: "bank",
                opening_balance: null,
                opening_date: null,
            }),
        }) as Account;
        assert.equal(created.opening_balance, null);
        assert.equal(created.balance, null);
    });

    it("enforces expected_due_date idempotency on bill pay & skip", () => {
        const boot0 = handleDemoRequest("/bootstrap") as Data;
        const txCount0 = boot0.transactions.length;
        const billsBefore = handleDemoRequest("/recurring-bills") as RecurringBill[];
        const laptop = billsBefore.find(b => b.id === "bill-laptop")!;
        assert.ok(laptop);
        const origDue = laptop.next_due_date;
        const origPaid = laptop.paid_installments;

        const firstPay = handleDemoRequest(`/recurring-bills/${laptop.id}/pay`, {
            method: "POST",
            body: JSON.stringify({
                account_id: "bca",
                expected_due_date: origDue,
            }),
        }) as { bill: RecurringBill; transaction_id: string | null };
        assert.equal(firstPay.bill.paid_installments, origPaid + 1);
        assert.notEqual(firstPay.bill.next_due_date, origDue);

        const txCount1 = (handleDemoRequest("/bootstrap") as Data).transactions.length;
        assert.equal(txCount1, txCount0 + 1);

        // Duplicate click with the SAME expected_due_date must be idempotent (no 2nd tx, no 2nd increment).
        const dupPay = handleDemoRequest(`/recurring-bills/${laptop.id}/pay`, {
            method: "POST",
            body: JSON.stringify({
                account_id: "bca",
                expected_due_date: origDue,
            }),
        }) as { bill: RecurringBill; transaction_id: string | null };
        assert.equal(dupPay.bill.paid_installments, origPaid + 1);
        assert.equal(dupPay.bill.next_due_date, firstPay.bill.next_due_date);
        const txCount2 = (handleDemoRequest("/bootstrap") as Data).transactions.length;
        assert.equal(txCount2, txCount1);

        const due2 = dupPay.bill.next_due_date;
        const skip1 = handleDemoRequest(`/recurring-bills/${laptop.id}/skip`, {
            method: "POST",
            body: JSON.stringify({ expected_due_date: due2 }),
        }) as { bill: RecurringBill };
        assert.notEqual(skip1.bill.next_due_date, due2);

        const skipDup = handleDemoRequest(`/recurring-bills/${laptop.id}/skip`, {
            method: "POST",
            body: JSON.stringify({ expected_due_date: due2 }),
        }) as { bill: RecurringBill };
        assert.equal(skipDup.bill.next_due_date, skip1.bill.next_due_date);
    });

    it("cleans up orphan references on account and category deletion", () => {
        handleDemoRequest("/accounts/gopay", { method: "DELETE" });
        const boot1 = handleDemoRequest("/bootstrap") as Data;
        assert.equal(boot1.accounts.some(a => a.id === "gopay"), false);
        assert.equal(
            (boot1.recurring_bills || []).some(b => b.account_id === "gopay"),
            false
        );

        handleDemoRequest("/categories/bills", { method: "DELETE" });
        const boot2 = handleDemoRequest("/bootstrap") as Data;
        assert.equal(boot2.categories.some(c => c.id === "bills"), false);
        assert.equal(
            boot2.budgets.some(b => b.category_id === "bills"),
            false
        );
        assert.equal(
            (boot2.recurring_bills || []).some(b => b.category_id === "bills"),
            false
        );
    });

    it("does not parse filename timestamps as Rupiah amounts in receipt scan", () => {
        const form = new FormData();
        const blob = new Blob(["fake"], { type: "image/jpeg" });
        form.append("file", blob, "IMG_20261201_142030.jpg");
        const scanned = handleDemoRequest("/receipts/scan", {
            method: "POST",
            body: form,
        }) as { amount: number };
        assert.notEqual(scanned.amount, 20261201);
        assert.ok(scanned.amount < 1_000_000);
    });

    it("throws on unknown routes instead of returning undefined", () => {
        assert.throws(() => handleDemoRequest("/unknown/v99/route"), /Endpoint sandbox tidak dikenal/);
    });

    it("shifts budget limits atomically on POST /budgets/transfer", () => {
        const boot0 = handleDemoRequest("/bootstrap") as Data;
        assert.ok(boot0.budgets.length >= 2);
        const src = boot0.budgets[0];
        const dst = boot0.budgets[1];
        const shift = 50_000;

        const res = handleDemoRequest("/budgets/transfer", {
            method: "POST",
            body: JSON.stringify({
                from_category_id: src.category_id,
                to_category_id: dst.category_id,
                amount: shift,
            }),
        }) as { from_budget: { amount: number }; to_budget: { amount: number } };
        assert.equal(res.from_budget.amount, src.amount - shift);
        assert.equal(res.to_budget.amount, dst.amount + shift);

        assert.throws(
            () =>
                handleDemoRequest("/budgets/transfer", {
                    method: "POST",
                    body: JSON.stringify({
                        from_category_id: src.category_id,
                        to_category_id: src.category_id,
                        amount: 10_000,
                    }),
                }),
            /harus berbeda/
        );
    });

    it("seeds realistic positive Tunai cash balance and positive daily safe allowance", () => {
        const boot = handleDemoRequest("/bootstrap") as Data;
        const cash = boot.accounts.find(a => a.id === "cash");
        assert.ok(cash && (cash.balance ?? 0) > 0, `Expected positive Tunai balance, got ${cash?.balance}`);
        assert.ok(
            (boot.summary.pacing?.safe_daily_allowance ?? 0) > 0,
            `Expected positive safe_daily_allowance, got ${boot.summary.pacing?.safe_daily_allowance}`
        );
    });
});
