import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { aggregateDailyTransactions, partitionDonutItems } from "../lib/charts";
import { buildCsvRows, formatCsvCell, safeCsvCell } from "../lib/csv";
import {
    type Account,
    type Category,
    type Transaction,
    categoryMatches,
    cycleMonthForDate,
    expense,
    income,
    isAssetAccount,
    period,
} from "../lib/domain";
import {
    formatSignedDots,
    parseSignedDigits,
    parseSignedDigitsOrNull,
} from "../lib/format";
import {
    buildTransactionPayload,
    computeAfterBalance,
    computeTransferAfterBalances,
    extractEditableSplits,
} from "../features/transactions/entryPayload";
import { computeReconnectDelayMs, isFatalCloseCode } from "../hooks/useRealtimeSync";

describe("csv formula injection guard", () => {
    it("neutralizes leading formula triggers including leading whitespace", () => {
        for (const raw of ["=SUM(A1)", "+cmd", "-1+1", "@SUM", "\t123", "\rabc", "   =HYPERLINK()"]) {
            assert.equal(safeCsvCell(raw), `'${raw}`);
        }
        assert.equal(safeCsvCell("Kopi Tuku"), "Kopi Tuku");
        assert.equal(safeCsvCell(null), "");
    });

    it("escapes quotes and prepends UTF-8 BOM", () => {
        assert.equal(formatCsvCell('Warung "Mba"'), '"Warung ""Mba"""');
        const csv = buildCsvRows(["Desc", "Amount"], [["=1+1", 50000]]);
        assert.ok(csv.startsWith("\uFEFF"));
        assert.ok(csv.includes('"\'=1+1","50000"'));
    });
});

describe("signed currency format & parser", () => {
    it("handles negative, zero, empty, and lone minus safely", () => {
        assert.equal(formatSignedDots("-1500000"), "-1.500.000");
        assert.equal(formatSignedDots("-"), "-");
        assert.equal(formatSignedDots(""), "");
        assert.equal(parseSignedDigits("-1.500.000"), -1500000);
        assert.equal(parseSignedDigits("0"), 0);
        assert.equal(parseSignedDigitsOrNull(""), null);
        assert.equal(parseSignedDigitsOrNull("-"), null);
        assert.equal(parseSignedDigitsOrNull("0"), 0);
        assert.equal(parseSignedDigitsOrNull("-250.000"), -250000);
    });
});

describe("domain period, asset kinds, and categoryMatches", () => {
    it("computes payday cycle boundaries accurately across leap and non-leap February", () => {
        assert.deepEqual(period("2026-02", 25), { start: "2026-01-25", end: "2026-02-24" });
        assert.deepEqual(period("2026-02", 31), { start: "2026-01-31", end: "2026-02-27" });
        assert.deepEqual(period("2024-02", 31), { start: "2024-01-31", end: "2024-02-28" });
        assert.equal(cycleMonthForDate("2026-01-25", 25), "2026-02");
        assert.equal(cycleMonthForDate("2026-01-24", 25), "2026-01");
    });

    it("matches parent category filter against child subcategories and split fee", () => {
        const categories: Category[] = [
            { id: "c-food", code: "FOOD", name: "Makan", kind: "expense", parent_id: null },
            { id: "c-coffee", code: "COFFEE", name: "Kopi", kind: "expense", parent_id: "c-food" },
            { id: "c-trans", code: "TRANS", name: "Transport", kind: "expense", parent_id: null },
        ];
        const childTx: Transaction = {
            id: "t1",
            date: "2026-04-10",
            kind: "expense",
            account_id: "a1",
            amount: 35000,
            description: "Kopi susu",
            category_id: "c-coffee",
            category_name: "Kopi",
        };
        const splitTx: Transaction = {
            id: "t2",
            date: "2026-04-10",
            kind: "expense",
            account_id: "a1",
            amount: 102500,
            description: "Split + fee",
            splits: [
                { category_id: "c-coffee", amount: 50000, role: "expense" },
                { category_id: "c-trans", amount: 50000, role: "expense" },
                { category_id: null, amount: 2500, role: "fee" },
            ],
        };
        assert.equal(categoryMatches(childTx, "Makan", categories), true);
        assert.equal(categoryMatches(childTx, "Kopi", categories), true);
        assert.equal(categoryMatches(childTx, "Transport", categories), false);
        assert.equal(categoryMatches(splitTx, "Makan", categories), true);
        assert.equal(categoryMatches(splitTx, "Biaya admin", categories), true);
    });

    it("distinguishes asset accounts and calculates expense/income helpers", () => {
        assert.equal(isAssetAccount({ kind: "investment" }), true);
        assert.equal(isAssetAccount({ kind: "gold" }), true);
        assert.equal(isAssetAccount({ kind: "deposit" }), true);
        assert.equal(isAssetAccount({ kind: "asset" }), true);
        assert.equal(isAssetAccount({ kind: "bank" }), false);
        assert.equal(isAssetAccount({ kind: "ewallet" }), false);

        const refund: Transaction = {
            id: "r1",
            date: "2026-04-10",
            kind: "refund",
            account_id: "a1",
            amount: 20000,
            description: "Refund",
        };
        const transfer: Transaction = {
            id: "tf1",
            date: "2026-04-10",
            kind: "transfer",
            account_id: "a1",
            to_account_id: "a2",
            amount: 500000,
            fee: 2500,
            description: "TF",
        };
        assert.equal(expense(refund), -20000);
        assert.equal(expense(transfer), 2500);
        assert.equal(income(transfer), 0);
    });
});

describe("charts aggregation & donut negative-credit partition", () => {
    it("separates refund credits from positive slices", () => {
        const res = partitionDonutItems([
            { name: "Makan", amount: 500000 },
            { name: "Belanja", amount: -100000 },
            { name: "Transport", amount: 200000 },
        ]);
        assert.equal(res.positiveTotal, 700000);
        assert.equal(res.positive.length, 2);
        assert.deepEqual(res.credits, [{ name: "Belanja", amount: -100000 }]);
    });

    it("aggregates daily expense with refunds and transfer fees", () => {
        const series = aggregateDailyTransactions(
            [
                { id: "1", date: "2026-04-01", kind: "expense", account_id: "a1", amount: 100000, description: "" },
                { id: "2", date: "2026-04-01", kind: "refund", account_id: "a1", amount: 30000, description: "" },
                { id: "3", date: "2026-04-01", kind: "transfer", account_id: "a1", to_account_id: "a2", amount: 200000, fee: 2500, description: "" },
                { id: "4", date: "2026-04-02", kind: "income", account_id: "a1", amount: 1000000, description: "" },
            ],
            "2026-04-01",
            "2026-04-02"
        );
        assert.equal(series[0].expense, 72500);
        assert.equal(series[1].income, 1000000);
    });
});

describe("entryPayload split preservation & edit balance preview", () => {
    const accBca: Account = { id: "bca", code: "BCA", name: "BCA", balance: 1_000_000 };
    const accGopay: Account = { id: "gopay", code: "GOPAY", name: "GoPay", balance: 500_000 };

    it("ignores fee splits and flags 3+ complex splits", () => {
        const tx2: Transaction = {
            id: "tx2",
            date: "2026-04-05",
            kind: "expense",
            account_id: "bca",
            amount: 100000,
            description: "Shop",
            splits: [
                { category_id: null, amount: 2500, role: "fee" },
                { category_id: "food", amount: 60000, role: "expense" },
                { category_id: "shop", amount: 40000, role: "expense" },
            ],
        };
        const ex2 = extractEditableSplits(tx2);
        assert.equal(ex2.nonFeeSplits.length, 2);
        assert.equal(ex2.nonFeeSplits[0].category_id, "food");
        assert.equal(ex2.hasMultiSplits, true);
        assert.equal(ex2.hasComplexSplits, false);

        const tx3: Transaction = {
            ...tx2,
            splits: [
                { category_id: "food", amount: 30000, role: "expense" },
                { category_id: "shop", amount: 40000, role: "expense" },
                { category_id: "bills", amount: 30000, role: "expense" },
            ],
        };
        const ex3 = extractEditableSplits(tx3);
        assert.equal(ex3.hasComplexSplits, true);
    });

    it("reverses old transaction delta during edit preview without double-counting", () => {
        // Suppose BCA was 1.100.000 before an expense of 100.000, so current balance is 1.000.000.
        // Editing that expense from 100.000 to 150.000 must preview 950.000 (not 850.000!).
        const oldExpense: Transaction = {
            id: "e1",
            date: "2026-04-05",
            kind: "expense",
            account_id: "bca",
            amount: 100_000,
            description: "Lunch",
        };
        assert.equal(computeAfterBalance(accBca, "expense", 150_000, 0, oldExpense), 950_000);

        // Editing transfer 200.000 + fee 2.500 (BCA -> GoPay) to 300.000 + fee 0:
        // Reversing old transfer restores BCA to 1.202.500 and GoPay to 300.000,
        // then applying new transfer yields BCA 902.500 and GoPay 600.000.
        const oldTransfer: Transaction = {
            id: "tf1",
            date: "2026-04-05",
            kind: "transfer",
            account_id: "bca",
            to_account_id: "gopay",
            amount: 200_000,
            fee: 2_500,
            description: "Topup",
        };
        const tfRes = computeTransferAfterBalances(accBca, accGopay, 300_000, 0, oldTransfer);
        assert.deepEqual(tfRes, {
            fromBefore: 1_000_000,
            fromAfter: 902_500,
            toBefore: 500_000,
            toAfter: 600_000,
        });
    });

    it("preserves 3+ splits when total is unchanged and blocks silent drop if total changes", () => {
        const preserved = [
            { category_id: "food", amount: 30_000 },
            { category_id: "shop", amount: 40_000 },
            { category_id: "bills", amount: 30_000 },
        ];
        const ok = buildTransactionPayload({
            isEdit: true,
            sourceRef: "ref",
            kind: "expense",
            txDate: "2026-04-10",
            description: "Edit catatan",
            accountId: "bca",
            toAccountId: "gopay",
            amount: "100.000",
            fee: "",
            catId: "food",
            split: true,
            splitAmount: "30.000",
            splitCatId: "shop",
            originalId: "",
            preservedSplits: preserved,
        });
        assert.ok("payload" in ok);
        assert.equal((ok.payload.splits as unknown[]).length, 3);

        const err = buildTransactionPayload({
            isEdit: true,
            sourceRef: "ref",
            kind: "expense",
            txDate: "2026-04-10",
            description: "Ubah total",
            accountId: "bca",
            toAccountId: "gopay",
            amount: "120.000",
            fee: "",
            catId: "food",
            split: true,
            splitAmount: "30.000",
            splitCatId: "shop",
            originalId: "",
            preservedSplits: preserved,
        });
        assert.ok("error" in err);
    });
});

describe("realtime websocket backoff & fatal close code policy", () => {
    it("recognizes fatal close codes 4401, 4403, and 4429", () => {
        assert.equal(isFatalCloseCode(4401), true);
        assert.equal(isFatalCloseCode(4403), true);
        assert.equal(isFatalCloseCode(4429), true);
        assert.equal(isFatalCloseCode(1006), false);
        assert.equal(isFatalCloseCode(1000), false);
        assert.equal(isFatalCloseCode(undefined), false);
    });

    it("caps exponential backoff with deterministic jitter", () => {
        assert.equal(computeReconnectDelayMs(0, () => 0.5), 1500);
        assert.equal(computeReconnectDelayMs(1, () => 0.5), 3000);
        assert.equal(computeReconnectDelayMs(20, () => 1), 37500);
        assert.equal(computeReconnectDelayMs(20, () => 0), 22500);
    });
});
