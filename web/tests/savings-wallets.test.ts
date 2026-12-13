import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { goalMonthsLeft, goalStatus, sortGoals } from "../features/savings/goalStatus";
import { liquidParts, walletFlows, walletShare } from "../features/wealth/walletStats";
import type { Goal, Transaction } from "../lib/domain";

const goal = (over: Partial<Goal>): Goal => ({ id: "g", name: "Target", target: 1_000_000, reserved: 0, ...over });
const tx = (over: Partial<Transaction>): Transaction => ({
    id: Math.random().toString(36),
    date: "2026-12-05",
    kind: "expense",
    account_id: "a",
    amount: 0,
    description: "",
    ...over,
});

describe("goalMonthsLeft", () => {
    it("sama dengan backend: ceil(hari / 30), minimal 1, dan 0 bila tenggat sudah lewat", () => {
        assert.equal(goalMonthsLeft("2026-12-14", "2026-12-13"), 1);
        assert.equal(goalMonthsLeft("2027-01-12", "2026-12-13"), 1);
        assert.equal(goalMonthsLeft("2027-01-13", "2026-12-13"), 2);
        assert.equal(goalMonthsLeft("2026-12-13", "2026-12-13"), 0);
        assert.equal(goalMonthsLeft("2026-11-30", "2026-12-13"), 0);
    });
});

describe("goalStatus", () => {
    const today = "2026-12-13";

    it("tercapai bila sisa target 0", () => {
        const s = goalStatus(goal({ reserved: 1_000_000, remaining_target: 0, target_date: "2027-06-30" }), today);
        assert.equal(s.kind, "done");
    });

    it("lewat tenggat bila tanggal target sudah lewat dan dana belum cukup", () => {
        const s = goalStatus(goal({ reserved: 200_000, remaining_target: 800_000, target_date: "2026-11-30" }), today);
        assert.equal(s.kind, "overdue");
        assert.match(s.when, /lewat tenggat/);
        assert.match(s.note, /Kurang Rp800rb/);
    });

    it("memakai monthly_suggestion backend untuk saran setoran", () => {
        const s = goalStatus(goal({ remaining_target: 600_000, monthly_suggestion: 100_000, target_date: "2027-06-13" }), today);
        assert.equal(s.kind, "plan");
        assert.match(s.when, /bln lagi/);
        assert.match(s.note, /Rp100rb\/bln/);
    });

    it("target tanpa tenggat menyebut kekurangannya", () => {
        const s = goalStatus(goal({ reserved: 250_000 }), today);
        assert.equal(s.kind, "open");
        assert.equal(s.when, "Tanpa tenggat");
        assert.match(s.note, /Kurang Rp750rb/);
    });
});

describe("sortGoals", () => {
    it("tenggat terdekat dulu, lalu tanpa tenggat, yang tercapai paling akhir", () => {
        const out = sortGoals([
            goal({ id: "done", name: "A", reserved: 1_000_000, remaining_target: 0, target_date: "2026-12-20" }),
            goal({ id: "open", name: "B" }),
            goal({ id: "late", name: "C", target_date: "2027-09-01" }),
            goal({ id: "soon", name: "D", target_date: "2027-01-01" }),
        ]);
        assert.deepEqual(
            out.map(g => g.id),
            ["soon", "late", "open", "done"],
        );
    });
});

describe("walletFlows", () => {
    it("transfer dihitung di kedua dompet dan biaya admin ikut keluar dari dompet asal", () => {
        const flows = walletFlows([
            tx({ kind: "income", account_id: "a", amount: 5_000_000 }),
            tx({ kind: "expense", account_id: "a", amount: 200_000 }),
            tx({ kind: "refund", account_id: "a", amount: 50_000 }),
            tx({ kind: "transfer", account_id: "a", to_account_id: "b", amount: 1_000_000, fee: 2_500 }),
        ]);
        assert.deepEqual(flows.get("a"), { inflow: 5_050_000, outflow: 1_202_500, count: 4 });
        assert.deepEqual(flows.get("b"), { inflow: 1_000_000, outflow: 0, count: 1 });
    });
});

describe("liquidParts", () => {
    it("uang bebas + amplop + tagihan = kas likuid", () => {
        const parts = liquidParts({
            liquid_balance: 10_000_000,
            free_liquid_balance: 6_000_000,
            reserved_balance: 3_000_000,
            unpaid_bills_cycle: 1_000_000,
            asset_balance: 0,
            net_worth: 10_000_000,
            unconfigured_accounts: 0,
        });
        assert.deepEqual(
            parts.map(p => [p.key, Math.round(p.pct)]),
            [
                ["free", 60],
                ["reserved", 30],
                ["bills", 10],
            ],
        );
    });

    it("uang bebas minus tidak ikut bar; bagian kosong dibuang", () => {
        const parts = liquidParts({
            liquid_balance: 1_000_000,
            free_liquid_balance: -500_000,
            reserved_balance: 1_500_000,
            unpaid_bills_cycle: 0,
            asset_balance: 0,
            net_worth: 1_000_000,
            unconfigured_accounts: 0,
        });
        assert.deepEqual(parts.map(p => p.key), ["reserved"]);
    });
});

describe("walletShare", () => {
    it("porsi 0 untuk saldo kosong atau minus", () => {
        assert.equal(walletShare(null, 100), 0);
        assert.equal(walletShare(-5, 100), 0);
        assert.equal(walletShare(25, 100), 25);
    });
});

describe("noteDemoGoalMove (demo)", () => {
    it("menarik dana memotong setoran terbaru lebih dulu", async () => {
        const { noteDemoGoalMove } = await import("../lib/demoPlan");
        const store = { categories: [], transactions: [], budgetSpecs: [], goalDeposits: [{ goal_id: "g", date: "2026-11-10", amount: 300 }] };
        noteDemoGoalMove(store, "g", 500);
        noteDemoGoalMove(store, "g", -600);
        assert.deepEqual(
            store.goalDeposits.map(d => d.amount),
            [200],
        );
    });
});
