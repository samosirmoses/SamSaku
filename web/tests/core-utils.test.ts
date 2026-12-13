import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { aggregateDailyTransactions, groupTopDonutSlices, partitionDonutItems } from "../lib/charts";
import { CATEGORY_ICON_CATALOG, resolveCategoryIconSpec, resolveWalletBrand } from "../lib/iconCatalog";
import { calcCommit, calcExpressionLabel, calcPress, calcPreviewValue, createCalcState } from "../lib/calculator";
import { buildCsvRows, formatCsvCell, safeCsvCell } from "../lib/csv";
import {
    type Account,
    type Category,
    type CategoryHint,
    type Data,
    type Transaction,
    categoryMatches,
    cycleMonthForDate,
    expense,
    income,
    isAssetAccount,
    period,
} from "../lib/domain";
import {
    type AppLockConfig,
    LOCKOUT_COOLDOWN_MS,
    MAX_FAILED_PIN_ATTEMPTS,
    getLockoutRemainingSeconds,
    hashPin,
    isValidPin,
    recordFailedPinAttempt,
    resetFailedPinAttempts,
    shouldAutoLockAfterBackground,
    shouldStayUnlockedAfterReload,
    REFRESH_GRACE_MS,
    verifyPinHash,
} from "../lib/appLock";
import { buildPendingPreviewTransaction, mergePendingTransactions } from "../lib/offlineMerge";
import { detectIosSafariNonStandalone } from "../lib/pwaDetect";
import {
    compactMoney,
    formatRelativeSync,
    formatSignedDots,
    money,
    parseSignedDigits,
    parseSignedDigitsOrNull,
} from "../lib/format";
import {
    MASKED_COMPACT,
    MASKED_FULL,
    formatDisplayCompact,
    formatDisplayMoney,
    formatScopedMoney,
    shouldMaskScope,
} from "../lib/privacy";
import { parseIndonesianAmount, parseQuickTransaction } from "../lib/quickParse";
import {
    buildTransactionPayload,
    computeAfterBalance,
    computeTransferAfterBalances,
    extractEditableSplits,
} from "../features/transactions/entryPayload";
import {
    classifyClose,
    computeReconnectDelayMs,
    isFatalCloseCode,
    shouldReconcileOnConnect,
} from "../hooks/useRealtimeSync";
import { isOwnEcho, needsBootstrap, publishRealtime, subscribeRealtime, topicsForEvent } from "../lib/realtimeBus";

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
        // Only a forbidden origin is permanently fatal; auth/cap/replaced closes recover on their own.
        assert.equal(isFatalCloseCode(4401), false);
        assert.equal(isFatalCloseCode(4403), true);
        assert.equal(isFatalCloseCode(4429), false);
        assert.equal(classifyClose(4401), "auth");
        assert.equal(classifyClose(4429), "slow");
        assert.equal(classifyClose(4409), "paused");
        assert.equal(classifyClose(4408), "retry");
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

describe("Phase 7 wallet-balance-only privacy masking, relative sync & donut top-5 grouping", () => {
    it("masks only 'balance' scope and never masks 'activity' cashflow/transactions/budgets", () => {
        assert.equal(formatDisplayMoney(150000, false), "Rp150.000");
        assert.equal(formatDisplayMoney(150000, true), MASKED_FULL);
        assert.equal(formatDisplayCompact(2_500_000, true), MASKED_COMPACT);

        assert.equal(shouldMaskScope("balance", { hideBalances: true }), true);
        assert.equal(shouldMaskScope("balance", { hideBalances: false }), false);
        assert.equal(shouldMaskScope("activity", { hideBalances: true }), false);
        assert.equal(shouldMaskScope("activity", { hideBalances: false }), false);

        assert.equal(formatScopedMoney(12_500_000, "balance", { hideBalances: true }), MASKED_FULL);
        assert.equal(formatScopedMoney(12_500_000, "balance", { hideBalances: true }, true), MASKED_COMPACT);
        assert.equal(formatScopedMoney(12_500_000, "balance", { hideBalances: false }), "Rp12.500.000");
        assert.equal(formatScopedMoney(45_000, "activity", { hideBalances: true }), "Rp45.000");
        assert.equal(formatScopedMoney(2_500_000, "activity", { hideBalances: true }, true), "Rp2,5jt");
    });

    it("formats negative money() and compactMoney() with U+2212 minus sign", () => {
        assert.equal(money(5000), "Rp5.000");
        assert.equal(money(0), "Rp0");
        assert.equal(money(-0), "Rp0");
        assert.equal(money(-5000), "\u2212Rp5.000");
        assert.equal(money(-1_250_000), "\u2212Rp1.250.000");

        assert.equal(compactMoney(500), "Rp500");
        assert.equal(compactMoney(5000), "Rp5rb");
        assert.equal(compactMoney(-500), "\u2212Rp500");
        assert.equal(compactMoney(-5000), "\u2212Rp5rb");
        assert.equal(compactMoney(-1_500_000), "\u2212Rp1,5jt");
        assert.equal(compactMoney(-2_000_000_000), "\u2212Rp2M");
        assert.equal(compactMoney(2_650_000), "Rp2,6jt");
        assert.equal(compactMoney(1_250_000_000), "Rp1,3M");
        assert.equal(compactMoney(7_000_000), "Rp7jt");
    });

    it("formats relative sync timestamps accurately", () => {
        const now = 1_700_000_000_000;
        assert.equal(formatRelativeSync(now - 10_000, now), "Baru saja");
        assert.equal(formatRelativeSync(now - 180_000, now), "3 mnt lalu");
        assert.equal(formatRelativeSync(now - 7_200_000, now), "2 jam lalu");
        assert.equal(formatRelativeSync(null, now), "");
    });

    it("groups donut slices past top 5 into Lainnya preserving exact sum", () => {
        const items = [
            { name: "A", amount: 500 },
            { name: "B", amount: 400 },
            { name: "C", amount: 300 },
            { name: "D", amount: 200 },
            { name: "E", amount: 150 },
            { name: "F", amount: 100 },
            { name: "G", amount: 50 },
        ];
        const grouped = groupTopDonutSlices(items, 5);
        assert.equal(grouped.slices.length, 6);
        assert.equal(grouped.slices[5].name, "Lainnya");
        assert.equal(grouped.slices[5].isOthers, true);
        assert.equal(grouped.slices[5].amount, 150);
        assert.equal(grouped.slices[5].count, 2);
        assert.equal(grouped.others.length, 2);

        const small = groupTopDonutSlices(items.slice(0, 4), 5);
        assert.equal(small.slices.length, 4);
        assert.equal(small.others.length, 0);
    });
});

describe("Phase 7 integer calculator & local quick-text parser", () => {
    it("evaluates chained +/- and 000 in exact integer Rupiah", () => {
        let st = createCalcState("");
        for (const k of ["2", "5", "000", "+", "1", "2", "000"] as const) {
            st = calcPress(st, k);
        }
        assert.equal(calcExpressionLabel(st), "25.000 + 12.000");
        assert.equal(calcPreviewValue(st), 37_000);
        st = calcPress(st, "-");
        st = calcPress(st, "7");
        st = calcPress(st, "000");
        assert.equal(calcPreviewValue(st), 30_000);
        st = calcCommit(st);
        assert.equal(st.current, "30000");
        assert.equal(st.operator, null);
    });

    it("parses Indonesian expense, income, and transfer quick-text locally", () => {
        const accounts: Account[] = [
            { id: "bca", code: "BCA", name: "myBCA", kind: "bank" },
            { id: "gopay", code: "GOPAY", name: "GoPay", kind: "ewallet" },
            { id: "cash", code: "TUNAI", name: "Tunai", kind: "cash" },
        ];
        const categories: Category[] = [
            { id: "c-food", code: "MAKAN", name: "Makan & Minum", kind: "expense" },
            { id: "c-sal", code: "GAJI", name: "Gaji", kind: "income" },
        ];
        const hints: CategoryHint[] = [
            { kind: "expense", category_id: "c-food", category_name: "Makan & Minum", pattern: "\\b(kopi|makan)\\b", source: "learned" },
            { kind: "income", category_id: "c-sal", category_name: "Gaji", pattern: "\\b(gaji)\\b", source: "default" },
        ];
        const ctx = { accounts, categories, transactions: [], categoryHints: hints, defaultAccountId: "bca", todayIso: "2026-12-03" };

        assert.equal(parseIndonesianAmount("1,5jt"), 1_500_000);
        assert.equal(parseIndonesianAmount("2.5rb"), 2_500);

        const exp = parseQuickTransaction("kopi susu 35rb gopay kemarin", ctx);
        assert.ok(exp);
        assert.equal(exp.kind, "expense");
        assert.equal(exp.amount, 35_000);
        assert.equal(exp.accountId, "gopay");
        assert.equal(exp.categoryId, "c-food");
        assert.equal(exp.date, "2026-12-02");

        const tf = parseQuickTransaction("tf 500rb dari bca ke gopay admin 2.5rb", ctx);
        assert.ok(tf);
        assert.equal(tf.kind, "transfer");
        assert.equal(tf.amount, 500_000);
        assert.equal(tf.fee, 2_500);
        assert.equal(tf.accountId, "bca");
        assert.equal(tf.toAccountId, "gopay");

        const topup = parseQuickTransaction("topup gopay 200k bca", ctx);
        assert.ok(topup);
        assert.equal(topup.kind, "transfer");
        assert.equal(topup.accountId, "bca");
        assert.equal(topup.toAccountId, "gopay");

        const withdraw = parseQuickTransaction("tarik tunai 1,5jt bca", ctx);
        assert.ok(withdraw);
        assert.equal(withdraw.kind, "transfer");
        assert.equal(withdraw.amount, 1_500_000);
        assert.equal(withdraw.accountId, "bca");
        assert.equal(withdraw.toAccountId, "cash");

        const inc = parseQuickTransaction("gaji 8,5jt bca", ctx);
        assert.ok(inc);
        assert.equal(inc.kind, "income");
        assert.equal(inc.amount, 8_500_000);
        assert.equal(inc.categoryId, "c-sal");
    });
});

describe("Phase 8 offline outbox merge, Safari iOS detect & App Lock PIN", () => {
    it("merges in-cycle pending items, skips out-of-cycle, and deduplicates settled source_ref", () => {
        const accounts: Account[] = [{ id: "bca", code: "BCA", name: "myBCA", kind: "bank", balance: 1_000_000 }];
        const categories: Category[] = [{ id: "c-food", code: "MAKAN", name: "Makan", kind: "expense" }];

        const p1 = buildPendingPreviewTransaction(
            "outbox-1",
            { date: "2026-12-03", kind: "expense", account_id: "bca", category_id: "c-food", amount: 30_000, description: "Kopi offline" },
            accounts,
            categories
        );
        const p2 = buildPendingPreviewTransaction(
            "outbox-2",
            { date: "2026-12-02", kind: "expense", account_id: "bca", category_id: "c-food", amount: 50_000, description: "Sudah masuk server" },
            accounts,
            categories
        );
        const p3 = buildPendingPreviewTransaction(
            "outbox-3",
            { date: "2026-10-15", kind: "expense", account_id: "bca", category_id: "c-food", amount: 20_000, description: "Siklus lama" },
            accounts,
            categories
        );

        const baseData: Data = {
            accounts,
            categories,
            transactions: [
                {
                    id: "srv-2",
                    date: "2026-12-02",
                    kind: "expense",
                    account_id: "bca",
                    amount: 50_000,
                    description: "Sudah masuk server",
                    source_ref: "outbox-2",
                },
            ],
            summary: { start: "2026-12-01", end: "2026-12-31", income: 0, expense: 50_000, net: -50_000, categories: [], reviews: 0 },
            budgets: [],
            goals: [],
            reviews: [],
            settings: { monthly_start_day: 1, weekly_start_day: 1, default_account_id: "bca" },
        };

        const merged = mergePendingTransactions(
            baseData,
            [
                { id: "outbox-1", createdAt: 1, attempts: 1, payload: {}, preview: p1, lastError: "Timeout" },
                { id: "outbox-2", createdAt: 2, attempts: 0, payload: {}, preview: p2 },
                { id: "outbox-3", createdAt: 3, attempts: 0, payload: {}, preview: p3 },
            ],
            "2026-12"
        );
        assert.ok(merged);
        assert.equal(merged.transactions.length, 2);
        assert.equal(merged.transactions[0].id, "pending:outbox-1");
        assert.equal(merged.transactions[0].pending, true);
        assert.equal(merged.transactions[0].pending_error, "Timeout");
        assert.equal(merged.transactions[0].account_name, "myBCA");
        assert.equal(merged.transactions[0].category_name, "Makan");
        assert.equal(merged.transactions[1].id, "srv-2");
    });

    it("detects Safari iOS/iPadOS browser tabs accurately while excluding standalone & non-Safari", () => {
        const iphoneSafari =
            "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
        const iphoneChrome =
            "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0.0.0 Mobile/15E148 Safari/604.1";
        const ipadDesktopUa =
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15";
        const androidChrome =
            "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36";

        assert.equal(detectIosSafariNonStandalone({ userAgent: iphoneSafari }), true);
        assert.equal(detectIosSafariNonStandalone({ userAgent: iphoneSafari, displayModeStandalone: true }), false);
        assert.equal(detectIosSafariNonStandalone({ userAgent: iphoneSafari, navigatorStandalone: true }), false);
        assert.equal(detectIosSafariNonStandalone({ userAgent: iphoneChrome }), false);
        assert.equal(detectIosSafariNonStandalone({ userAgent: ipadDesktopUa, maxTouchPoints: 5 }), true);
        assert.equal(detectIosSafariNonStandalone({ userAgent: ipadDesktopUa, maxTouchPoints: 0 }), false);
        assert.equal(detectIosSafariNonStandalone({ userAgent: androidChrome, maxTouchPoints: 5 }), false);
    });

    it("hashes/verifies 4 & 6 digit PINs via PBKDF2-SHA256 and enforces 5-attempt lockout & auto-lock", async () => {
        assert.equal(isValidPin("1234"), true);
        assert.equal(isValidPin("123456"), true);
        assert.equal(isValidPin("123"), false);
        assert.equal(isValidPin("12345"), false);
        assert.equal(isValidPin("abcd"), false);

        const hashed = await hashPin("2580");
        assert.equal(hashed.algo, "pbkdf2-sha256");
        assert.ok(hashed.salt.length > 10);
        assert.ok(hashed.hash.length > 20);

        let cfg: AppLockConfig = {
            enabled: true,
            pinHash: hashed.hash,
            pinSalt: hashed.salt,
            hashAlgo: hashed.algo,
            pinLength: 4,
            autoLockMinutes: 1,
            failedAttempts: 0,
            lockedUntil: null,
        };
        assert.equal(await verifyPinHash("2580", cfg), true);
        assert.equal(await verifyPinHash("0000", cfg), false);

        const now = 1_700_000_000_000;
        for (let i = 1; i < MAX_FAILED_PIN_ATTEMPTS; i++) {
            cfg = recordFailedPinAttempt(cfg, now);
            assert.equal(cfg.failedAttempts, i);
            assert.equal(getLockoutRemainingSeconds(cfg, now), 0);
        }
        cfg = recordFailedPinAttempt(cfg, now);
        assert.equal(cfg.failedAttempts, 0);
        assert.equal(cfg.lockedUntil, now + LOCKOUT_COOLDOWN_MS);
        assert.equal(getLockoutRemainingSeconds(cfg, now + 5_000), 25);
        assert.equal(getLockoutRemainingSeconds(cfg, now + LOCKOUT_COOLDOWN_MS + 1), 0);

        const cleared = resetFailedPinAttempts(cfg);
        assert.equal(cleared.failedAttempts, 0);
        assert.equal(cleared.lockedUntil, null);

        assert.equal(shouldAutoLockAfterBackground(null, 0, now), false);
        assert.equal(shouldAutoLockAfterBackground(now - 500, 0, now), true);
        assert.equal(shouldAutoLockAfterBackground(now - 59_000, 1, now), false);
        assert.equal(shouldAutoLockAfterBackground(now - 60_000, 1, now), true);
        assert.equal(shouldAutoLockAfterBackground(now - 300_000, 5, now), true);

        // Refresh in the same tab keeps the unlock session within the auto-lock window.
        assert.equal(shouldStayUnlockedAfterReload(null, 1, now), false);
        const session = { unlockedAt: now - 120_000, lastSeenAt: now - 2_000 };
        assert.equal(shouldStayUnlockedAfterReload(session, 1, now), true);
        assert.equal(shouldStayUnlockedAfterReload(session, 0, now), true);
        assert.equal(shouldStayUnlockedAfterReload({ ...session, lastSeenAt: now - REFRESH_GRACE_MS }, 0, now), false);
        assert.equal(shouldStayUnlockedAfterReload({ ...session, lastSeenAt: now - 60_000 }, 1, now), false);
        assert.equal(shouldStayUnlockedAfterReload({ ...session, lastSeenAt: now + 5_000 }, 1, now), false);
    });
});

describe("v4.0 icon catalog & Indonesian wallet brand resolver", () => {
    it("provides 40+ curated icons and matches Indonesian categories & banks accurately", () => {
        assert.ok(CATEGORY_ICON_CATALOG.length >= 40);
        assert.equal(resolveCategoryIconSpec("Kopi Kenangan").key, "coffee");
        assert.equal(resolveCategoryIconSpec("Transportasi").key, "transport");
        assert.equal(resolveCategoryIconSpec("Tas kerja").key, "fashion");
        assert.equal(resolveCategoryIconSpec("Kosmetik").key, "selfcare");
        assert.equal(resolveCategoryIconSpec("Investasi").key, "investment");
        assert.equal(resolveCategoryIconSpec("Dompet cadangan").key, "default");
        assert.equal(resolveCategoryIconSpec("Perbankan").key, "default");
        assert.equal(resolveCategoryIconSpec("Custom", "health").key, "health");
        assert.equal(resolveWalletBrand("BCA Utama", "bank").code, "BCA");
        assert.equal(resolveWalletBrand("GoPay", "ewallet").code, "GP");
        assert.equal(resolveWalletBrand("DANA", "ewallet").code, "DNA");
        assert.equal(resolveWalletBrand("Reksadana Pasar Uang", "investment").code, "INV");
        assert.equal(resolveWalletBrand("Emas Antam", "gold").code, "AU");
    });
});


describe("realtime reconcile & topic fan-out", () => {
    it("reconciles after reconnect only when the server sequence moved", () => {
        const base = { hasConnectedOnce: true, needsReconcile: true, lastSeq: 7, msSinceFetch: 0 };
        assert.equal(shouldReconcileOnConnect({ ...base, serverSeq: 7 }), false);
        assert.equal(shouldReconcileOnConnect({ ...base, serverSeq: 9 }), true);
        // Server restarted (sequence reset) → must refetch.
        assert.equal(shouldReconcileOnConnect({ ...base, serverSeq: 0 }), true);
        // Older server without seq → always reconcile after a drop.
        assert.equal(shouldReconcileOnConnect({ ...base, serverSeq: undefined }), true);
        // First connect: only when data is older than the handshake window.
        assert.equal(
            shouldReconcileOnConnect({ hasConnectedOnce: false, needsReconcile: false, lastSeq: null, serverSeq: 3, msSinceFetch: 500 }),
            false
        );
        assert.equal(
            shouldReconcileOnConnect({ hasConnectedOnce: false, needsReconcile: false, lastSeq: null, serverSeq: 3, msSinceFetch: 9000 }),
            true
        );
    });

    it("maps backend events to topics and skips bootstrap for profile-only pushes", () => {
        assert.ok(topicsForEvent("bill:paid").includes("bills"));
        assert.ok(topicsForEvent("asset:valued").includes("valuations"));
        assert.ok(topicsForEvent("data:restored").includes("imports"));
        assert.ok(topicsForEvent("something:new").includes("ledger"));
        assert.equal(needsBootstrap("transaction:created"), true);
        assert.equal(needsBootstrap("profile:updated"), false);
        assert.equal(needsBootstrap("users:updated"), false);
    });

    it("recognises own-tab echoes and fans out only to matching listeners", () => {
        assert.equal(isOwnEcho({ origin: "tab-1" }, "tab-1"), true);
        assert.equal(isOwnEcho({ origin: "tab-2" }, "tab-1"), false);
        assert.equal(isOwnEcho({}, "tab-1"), false);
        const seen: string[] = [];
        const off = subscribeRealtime((msg, topics) => {
            if (topics.includes("imports")) seen.push(msg.event);
        });
        publishRealtime({ event: "import:done" });
        publishRealtime({ event: "goal:updated" });
        off();
        publishRealtime({ event: "import:done" });
        assert.deepEqual(seen, ["import:done"]);
    });
});
