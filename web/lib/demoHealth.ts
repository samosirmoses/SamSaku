/** Sandbox (demo) approximation of GET /v1/analytics/health, built from already-computed demo data. */
import type { Budget, Goal, RecurringBill, Transaction, TrendsData, WealthOverview } from "./domain";
import type { BillOccurrence, HealthData, HealthGrade, HealthInsight, HealthRatio } from "./health";

const MONTHLY: Record<string, [number, number]> = { monthly: [1, 1], weekly: [52, 12], yearly: [1, 12] };

function addDays(iso: string, days: number): string {
    const d = new Date(iso + "T12:00:00");
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
}

function grade(v: number | null, good: number, fair: number, higher: boolean): HealthGrade {
    if (v === null) return "unknown";
    if (higher) return v >= good ? "good" : v >= fair ? "fair" : "poor";
    return v <= good ? "good" : v <= fair ? "fair" : "poor";
}

function occurrences(bills: RecurringBill[], start: string, end: string): BillOccurrence[] {
    const out: BillOccurrence[] = [];
    for (const b of bills.filter(x => x.active)) {
        let cur = b.next_due_date;
        for (let n = 0; cur <= end && n < 60; n++) {
            if (b.remaining_installments != null && n >= b.remaining_installments) break;
            if (cur >= start || b.status === "overdue") {
                out.push({
                    bill_id: b.id,
                    name: b.name,
                    kind: b.kind,
                    amount: b.amount,
                    date: cur < start ? start : cur,
                    overdue: cur < start,
                });
            }
            if (b.frequency === "weekly") cur = addDays(cur, 7);
            else {
                const d = new Date(cur + "T12:00:00");
                d.setMonth(d.getMonth() + (b.frequency === "yearly" ? 12 : 1));
                cur = d.toISOString().slice(0, 10);
            }
        }
    }
    return out.sort((a, b) => a.date.localeCompare(b.date));
}

export function computeDemoHealth(input: {
    todayIso: string;
    trends: TrendsData;
    bills: RecurringBill[];
    goals: Goal[];
    budgets: Budget[];
    wealth: WealthOverview;
    transactions: Transaction[];
}): HealthData {
    const { todayIso, trends, bills, goals, budgets, wealth } = input;
    const series = trends.series;
    const current = series[series.length - 1];
    const recent = series.slice(0, -1).filter(c => c.income > 0 || c.expense > 0).slice(-3);
    const avgIncome = recent.length ? Math.floor(recent.reduce((s, c) => s + c.income, 0) / recent.length) : 0;
    const avgExpense = recent.length ? Math.floor(recent.reduce((s, c) => s + c.expense, 0) / recent.length) : 0;
    const active = bills.filter(b => b.active);
    let fixed = 0;
    let inst = 0;
    let sinking = 0;
    let outstanding = 0;
    for (const b of active) {
        const [num, den] = MONTHLY[b.frequency] || [1, 1];
        const monthly = Math.ceil((b.amount * num) / den);
        if (b.kind === "installment") {
            inst += monthly;
            outstanding += b.amount * (b.remaining_installments || 0);
        } else fixed += monthly;
        if (b.frequency === "yearly") sinking += monthly;
    }
    const budgetTotal = budgets.reduce((s, b) => s + b.amount, 0);
    const goalsMonthly = goals.reduce((s, g) => s + (g.monthly_suggestion || 0), 0);
    const planned = current.income >= avgIncome ? current.income : avgIncome;
    const commitments = fixed + inst + budgetTotal + goalsMonthly;
    const leftover = planned - commitments;
    const status = planned <= 0 ? "no_income" : leftover < 0 ? "deficit" : leftover * 20 < planned ? "tight" : "covered";

    const savBase = recent.filter(c => c.income > 0);
    const savingRate = savBase.length
        ? Math.round((100 * savBase.reduce((s, c) => s + c.income - c.expense, 0)) / savBase.reduce((s, c) => s + c.income, 0))
        : null;
    const debt = planned > 0 ? Math.round((100 * inst) / planned) : null;
    const fixedRatio = planned > 0 ? Math.round((100 * (fixed + inst)) / planned) : null;
    const need = Math.max(avgExpense, fixed + inst);
    const emergency = need > 0 ? Math.round((10 * Math.max(0, wealth.liquid_balance - wealth.reserved_balance)) / need) / 10 : null;
    const ratios: HealthRatio[] = [
        { id: "saving_rate", value: savingRate, unit: "percent", target: "≥ 20%", grade: grade(savingRate, 20, 10, true) },
        { id: "debt_ratio", value: debt, unit: "percent", target: "≤ 30%", grade: grade(debt, 30, 40, false) },
        { id: "fixed_cost_ratio", value: fixedRatio, unit: "percent", target: "≤ 50%", grade: grade(fixedRatio, 50, 70, false) },
        { id: "emergency_fund", value: emergency, unit: "months", target: "3–6 bulan", grade: grade(emergency, 6, 3, true) },
    ];
    const pts: Record<string, number> = { good: 25, fair: 15, poor: 5 };
    const graded = ratios.filter(r => r.grade in pts);
    const score = graded.length ? Math.round((graded.reduce((s, r) => s + pts[r.grade], 0) * 4) / graded.length) : null;

    const upcoming = occurrences(active, todayIso, addDays(todayIso, 30));
    const ahead = occurrences(active, addDays(todayIso, 1), addDays(todayIso, 30));
    const avgDaily = Math.floor(avgExpense / 30);
    let bal = wealth.liquid_balance;
    let minBal = bal;
    let minDate = todayIso;
    let firstNeg: string | null = null;
    const fseries = Array.from({ length: 30 }, (_, i) => {
        const date = addDays(todayIso, i + 1);
        const billAmt = ahead.filter(o => o.date === date).reduce((s, o) => s + o.amount, 0);
        const income = Number(date.slice(8)) === 1 && avgIncome > 0 && date.slice(0, 7) !== todayIso.slice(0, 7) ? avgIncome : 0;
        bal += income - billAmt - avgDaily;
        if (bal < minBal) [minBal, minDate] = [bal, date];
        if (bal < 0 && !firstNeg) firstNeg = date;
        return { date, balance: bal, income, bills: billAmt };
    });

    const avgNet = Math.max(0, avgIncome - avgExpense);
    const insights: HealthInsight[] = [
        status === "deficit"
            ? { id: "coverage-deficit", severity: "action", title: "Rencana bulan ini melebihi pemasukan", detail: "Kecilkan anggaran atau tunda target." }
            : { id: "coverage-ok", severity: "positive", title: "Pemasukan menutup semua rencana", detail: "Sisa bisa dialokasikan ke target atau dana darurat." },
    ];
    return {
        as_of: todayIso,
        month: current.month,
        cycle_start: current.start,
        cycle_end: current.end,
        history_cycles: recent.length,
        score,
        coverage: {
            month: current.month,
            income_basis: current.income >= avgIncome ? (current.income > 0 ? "actual" : "none") : "average",
            income_actual: current.income,
            income_average: avgIncome,
            income_planned: planned,
            bills_fixed: fixed,
            bills_installments: inst,
            budgets_flexible: budgetTotal,
            goals_monthly: goalsMonthly,
            commitments_total: commitments,
            leftover,
            coverage_percent: commitments > 0 ? Math.round((100 * planned) / commitments) : null,
            status,
            spent_so_far: current.expense,
        },
        ratios,
        bills: {
            active_count: active.length,
            monthly_total: fixed + inst,
            monthly_fixed: fixed,
            monthly_installments: inst,
            yearly_sinking_monthly: sinking,
            installment_outstanding: outstanding,
            installment_payoffs: [],
            upcoming_30d: upcoming,
            upcoming_30d_total: upcoming.reduce((s, o) => s + o.amount, 0),
            overdue_total: upcoming.filter(o => o.overdue).reduce((s, o) => s + o.amount, 0),
        },
        goals: goals.map(g => {
            const remaining = g.remaining_target ?? Math.max(0, g.target - g.reserved);
            return {
                id: g.id,
                name: g.name,
                target: g.target,
                reserved: g.reserved,
                percent: g.percent ?? 0,
                remaining,
                target_date: g.target_date || null,
                monthly_suggestion: g.monthly_suggestion ?? null,
                status: remaining === 0 ? "achieved" : !g.target_date ? "no_deadline" : avgNet >= (g.monthly_suggestion || 0) ? "on_track" : "behind",
                eta_months: remaining > 0 && avgNet > 0 ? Math.ceil(remaining / avgNet) : null,
            };
        }),
        forecast: {
            days: 30,
            start_balance: wealth.liquid_balance,
            avg_daily_spend: avgDaily,
            payday_day: avgIncome > 0 ? 1 : null,
            expected_income: avgIncome,
            end_balance: bal,
            min_balance: minBal,
            min_date: minDate,
            first_negative_date: firstNeg,
            series: fseries,
        },
        patterns: {
            small_leaks: { threshold: 50000, count: 0, total: 0, monthly_average: 0, share_percent: 0 },
            weekday: { avg_weekend_daily: 0, avg_weekday_daily: 0, weekend_ratio: null },
            payday: { payday_day: null, post_payday_7d_avg: 0, avg_7d: 0, spike_ratio: null },
            subscriptions: [],
            anomalies: [],
            lifestyle_creep: { available: false },
        },
        insights,
    };
}
