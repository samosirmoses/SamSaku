/** Pure status summary builder for Analisa → Siklus Ini (active pacing vs past/future cycle recap). */
import { type Summary, money } from "./domain";

export type CycleStatusTone = "safe" | "warn" | "danger" | "neutral";

export type CycleStatus = {
    tone: CycleStatusTone;
    title: string;
    detail: string;
};

/**
 * Summarize whether the displayed cycle is on track (active cycle) or how it ended (past/future cycle).
 * Pure function: no clock reads; caller supplies `todayIso` (`YYYY-MM-DD` WIB).
 */
export function buildCycleStatus(summary: Summary, todayIso: string): CycleStatus {
    const start = summary.start;
    const end = summary.end;
    const income = summary.income ?? 0;
    const expense = summary.expense ?? 0;
    const net = income - expense;
    const pacing = summary.pacing;

    // 1. Non-active cycles: future or past
    if (start && todayIso < start) {
        return {
            tone: "neutral",
            title: "Siklus belum dimulai",
            detail: "Belum ada aktivitas pada periode ini.",
        };
    }

    const isPast = Boolean((end && todayIso > end) || (!end && pacing && pacing.days_remaining <= 0));
    if (isPast) {
        if (income === 0 && expense === 0) {
            return {
                tone: "neutral",
                title: "Siklus selesai tanpa transaksi",
                detail: "Tidak ada pemasukan maupun pengeluaran tercatat.",
            };
        }
        if (income <= 0) {
            return {
                tone: "neutral",
                title: "Siklus selesai tanpa pemasukan",
                detail: `Total pengeluaran ${money(expense)}.`,
            };
        }
        if (net >= 0) {
            const rate = Math.round((net / income) * 100);
            return {
                tone: "safe",
                title: `Siklus selesai dengan surplus ${money(net)}`,
                detail: `Rasio ditabung ${rate}% dari pemasukan.`,
            };
        }
        return {
            tone: "danger",
            title: `Siklus selesai dengan defisit ${money(Math.abs(net))}`,
            detail: `Pengeluaran melebihi pemasukan siklus ini.`,
        };
    }

    // 2. Active cycle: derive calm status from pacing & cashflow
    const daysRemaining = pacing?.days_remaining ?? 0;
    const safeDaily = pacing?.safe_daily_allowance ?? 0;
    const status = pacing?.pacing_status ?? "no_budget";

    if (status === "over") {
        const overAmt = Math.max(0, (pacing?.total_budget_spent ?? 0) - (pacing?.total_budget ?? 0));
        return {
            tone: "danger",
            title: "Anggaran sudah terlewati",
            detail:
                overAmt > 0
                    ? `Lebih ${money(overAmt)} dari batas · sisa ${daysRemaining} hari`
                    : `Sisa ${daysRemaining} hari di siklus ini`,
        };
    }

    if (status === "ahead") {
        return {
            tone: "warn",
            title: "Belanja lebih cepat dari rencana",
            detail:
                safeDaily > 0
                    ? `Sisa aman ${money(safeDaily)}/hari · ${daysRemaining} hari lagi`
                    : `Sisa anggaran habis · ${daysRemaining} hari lagi`,
        };
    }

    if (status === "on_track") {
        return {
            tone: "safe",
            title: "Laju belanja aman",
            detail:
                safeDaily > 0
                    ? `Sisa aman ${money(safeDaily)}/hari · ${daysRemaining} hari lagi`
                    : `Sisa ${daysRemaining} hari di siklus ini`,
        };
    }

    // status === "no_budget"
    if (income <= 0) {
        return {
            tone: "neutral",
            title: "Belum ada pemasukan",
            detail:
                expense > 0
                    ? `Pengeluaran tercatat ${money(expense)} · belum ada anggaran`
                    : "Catat pemasukan atau atur anggaran untuk memantau laju.",
        };
    }

    if (expense > income) {
        return {
            tone: "warn",
            title: "Pengeluaran melampaui pemasukan",
            detail: `Selisih ${money(expense - income)} · belum ada anggaran`,
        };
    }

    return {
        tone: "neutral",
        title: "Belum ada anggaran",
        detail:
            safeDaily > 0
                ? `Sisa aman ${money(safeDaily)}/hari · ${daysRemaining} hari lagi`
                : `Sisa ${daysRemaining} hari di siklus ini`,
    };
}
