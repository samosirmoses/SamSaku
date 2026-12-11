/** Sandbox (demo) approximation of GET /v1/analytics/health, built from already-computed demo data. */
import type { Budget, Category, Goal, RecurringBill, Transaction, TrendsData, WealthOverview } from "./domain";
import type {
    BillOccurrence,
    HealthBudgetWatch,
    HealthCategoryGroup,
    HealthData,
    HealthGrade,
    HealthInsight,
    HealthRatio,
} from "./health";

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

function demoBudgetWatch(budgets: Budget[], todayIso: string, start: string, end: string): HealthBudgetWatch[] {
    const day = (iso: string) => new Date(iso + "T12:00:00").getTime() / 86400000;
    const elapsed = Math.max(1, Math.round(day(todayIso) - day(start)) + 1);
    return budgets
        .filter(b => b.status !== "paused" && b.amount > 0)
        .map(b => {
            const remaining = b.amount - b.spent;
            let state: HealthBudgetWatch["state"] = b.spent > b.amount ? "over" : "ok";
            let overrun: string | null = null;
            if (state === "ok" && b.spent > 0) {
                const date = addDays(todayIso, Math.floor((remaining * elapsed) / b.spent));
                if (date <= end) [state, overrun] = ["will_overrun", date];
            }
            return {
                category_id: b.category_id,
                category_name: b.category_name,
                parent_id: b.parent_id ?? null,
                covered_by_parent: Boolean(b.covered_by_parent),
                amount: b.amount,
                spent: b.spent,
                remaining,
                percent: b.percent,
                projected: b.projected ?? b.spent,
                daily_allowance: b.daily_allowance ?? 0,
                state,
                overrun_date: overrun,
                history_cycles: 0,
                history_over_count: 0,
                history_avg_spent: null,
            };
        })
        .sort(
            (a, b) => ["over", "will_overrun", "ok"].indexOf(a.state) - ["over", "will_overrun", "ok"].indexOf(b.state),
        );
}

function demoGroups(
    categories: Category[],
    transactions: Transaction[],
    start: string,
    end: string,
): HealthCategoryGroup[] {
    const byId = new Map(categories.map(c => [c.id, c]));
    const rootOf = (id: string) => {
        let cur = byId.get(id);
        for (let n = 0; cur?.parent_id && n < 5; n++) cur = byId.get(cur.parent_id) || cur;
        return cur;
    };
    const groups = new Map<string, HealthCategoryGroup>();
    for (const t of transactions) {
        if (t.kind !== "expense" || !t.category_id || t.date < start || t.date > end) continue;
        const root = rootOf(t.category_id);
        if (!root) continue;
        const g = groups.get(root.id) || {
            category_id: root.id,
            name: root.name,
            icon: root.icon ?? null,
            spent: 0,
            avg_spent: 0,
            change_percent: null,
            budget: null,
            share_percent: 0,
            children: [],
        };
        g.spent += t.amount;
        if (t.category_id !== root.id) {
            const child = g.children.find(c => c.category_id === t.category_id);
            if (child) child.spent += t.amount;
            else
                g.children.push({
                    category_id: t.category_id,
                    name: byId.get(t.category_id)?.name || "",
                    spent: t.amount,
                });
        }
        groups.set(root.id, g);
    }
    const list = Array.from(groups.values()).sort((a, b) => b.spent - a.spent);
    const total = Math.max(
        1,
        list.reduce((s, g) => s + g.spent, 0),
    );
    for (const g of list) g.share_percent = Math.round((100 * g.spent) / total);
    return list;
}

export function computeDemoHealth(input: {
    todayIso: string;
    trends: TrendsData;
    bills: RecurringBill[];
    goals: Goal[];
    budgets: Budget[];
    wealth: WealthOverview;
    transactions: Transaction[];
    categories: Category[];
}): HealthData {
    const { todayIso, trends, bills, goals, budgets, wealth } = input;
    const series = trends.series;
    const current = series[series.length - 1];
    const recent = series
        .slice(0, -1)
        .filter(c => c.income > 0 || c.expense > 0)
        .slice(-3);
    const avgIncome = recent.length ? Math.floor(recent.reduce((s, c) => s + c.income, 0) / recent.length) : 0;
    const avgExpense = recent.length ? Math.floor(recent.reduce((s, c) => s + c.expense, 0) / recent.length) : 0;
    const active = bills.filter(b => b.active);
    let fixed = 0;
    let inst = 0;
    let sinking = 0;
    let outstanding = 0;
    for (const b of active) {
        if (b.remaining_installments === 0) continue;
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
    const status =
        planned <= 0 ? "no_income" : leftover < 0 ? "deficit" : leftover * 20 < planned ? "tight" : "covered";

    const savBase = recent.filter(c => c.income > 0);
    const savingRate = savBase.length
        ? Math.round(
              (100 * savBase.reduce((s, c) => s + c.income - c.expense, 0)) / savBase.reduce((s, c) => s + c.income, 0),
          )
        : null;
    const debt = planned > 0 ? Math.round((100 * inst) / planned) : null;
    const fixedRatio = planned > 0 ? Math.round((100 * (fixed + inst)) / planned) : null;
    const need = Math.max(avgExpense, fixed + inst);
    const emergency =
        need > 0 ? Math.round((10 * Math.max(0, wealth.liquid_balance - wealth.reserved_balance)) / need) / 10 : null;
    const savNum = savBase.length ? Math.round(savBase.reduce((s, c) => s + c.income - c.expense, 0) / savBase.length) : 0;
    const savDen = savBase.length ? Math.round(savBase.reduce((s, c) => s + c.income, 0) / savBase.length) : 0;
    const freeCash = Math.max(0, wealth.liquid_balance - wealth.reserved_balance);
    const bd = (n: number, d: number, ns: "balance" | "activity" = "activity") => ({
        numerator: n, denominator: d, numerator_scope: ns, denominator_scope: "activity" as const,
    });
    const ratios: HealthRatio[] = [
        { id: "saving_rate", value: savingRate, unit: "percent", target: "≥ 20%", grade: grade(savingRate, 20, 10, true), breakdown: savBase.length ? bd(savNum, savDen) : null },
        { id: "debt_ratio", value: debt, unit: "percent", target: "≤ 30%", grade: grade(debt, 30, 40, false), breakdown: planned > 0 ? bd(inst, planned) : null },
        { id: "fixed_cost_ratio", value: fixedRatio, unit: "percent", target: "≤ 50%", grade: grade(fixedRatio, 50, 70, false), breakdown: planned > 0 ? bd(fixed + inst, planned) : null },
        { id: "emergency_fund", value: emergency, unit: "months", target: "3–6 bulan", grade: grade(emergency, 6, 3, true), breakdown: need > 0 ? bd(freeCash, need, "balance") : null },
    ];
    const pts: Record<string, number> = { good: 25, fair: 15, poor: 5 };
    const graded = ratios.filter(r => r.grade in pts);
    const score =
        graded.length >= 2 ? Math.round((graded.reduce((s, r) => s + pts[r.grade], 0) * 4) / graded.length) : null;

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
        const income =
            Number(date.slice(8)) === 1 && avgIncome > 0 && date.slice(0, 7) !== todayIso.slice(0, 7) ? avgIncome : 0;
        bal += income - billAmt - avgDaily;
        if (bal < minBal) [minBal, minDate] = [bal, date];
        if (bal < 0 && !firstNeg) firstNeg = date;
        return { date, balance: bal, income, bills: billAmt };
    });

    const avgNet = Math.max(0, avgIncome - avgExpense);
    const totalGoalsMonthly = goals.reduce(
        (s, g) => s + ((g.remaining_target ?? Math.max(0, g.target - g.reserved)) > 0 ? g.monthly_suggestion || 0 : 0),
        0,
    );
    const dayNum = (iso: string) => Math.round(new Date(iso + "T12:00:00").getTime() / 86400000);
    const daysTotal = Math.max(1, dayNum(current.end) - dayNum(current.start) + 1);
    const daysElapsed = Math.max(1, Math.min(daysTotal, dayNum(todayIso) - dayNum(current.start) + 1));
    const projectedExp = current.expense > 0 ? Math.floor((current.expense * daysTotal) / daysElapsed) : 0;
    const rawInsights: HealthInsight[] = [
        status === "deficit"
            ? { id: "coverage-deficit", severity: "action", title: "Rencana bulan ini melebihi pemasukan", detail: "Kecilkan anggaran atau tunda target.", action_page: "budgets", action_label: "Atur di Anggaran" }
            : { id: "coverage-ok", severity: "positive", title: "Pemasukan menutup semua rencana", detail: "Sisa bisa dialokasikan ke target atau dana darurat.", action_page: "goals", action_label: "Lihat Tabungan" },
    ];
    if (planned > 0 && projectedExp > planned)
        rawInsights.push({ id: "projected-over-income", severity: "warning", title: "Proyeksi belanja siklus ini melebihi pemasukan", detail: "Kurangi ritme belanja agar tidak melampaui rencana pemasukan.", action_page: "budgets", action_label: "Cek Anggaran" });
    if (current.income === 0 && daysElapsed > 10)
        rawInsights.push({ id: "no-income-yet", severity: "info", title: "Belum ada pemasukan tercatat di siklus ini", detail: `Sudah hari ke-${daysElapsed} siklus berjalan. Catat pemasukan jika sudah masuk.`, action_page: "transactions", action_label: "Catat Pemasukan" });
    const hasDaruratGoal = goals.some(g => (g.remaining_target ?? Math.max(0, g.target - g.reserved)) > 0 && /darurat/i.test(g.name));
    if ((ratios[3].grade === "poor" || ratios[3].grade === "fair") && !hasDaruratGoal)
        rawInsights.push({ id: "emergency-no-goal", severity: "info", title: "Belum ada target khusus dana darurat", detail: "Buat target dana darurat di Tabungan agar penyisihan bulanan lebih terukur.", action_page: "savings", action_label: "Buat Target" });
    if (ratios[0].grade === "good")
        rawInsights.push({ id: "saving-rate-good", severity: "positive", title: `Rasio tabungan sehat (${savingRate}%)`, detail: "Rata-rata tabungan 3 siklus terakhir sudah memenuhi target minimal 20% pemasukan.", action_page: "savings", action_label: "Ke Tabungan" });
    const sevOrder: Record<HealthInsight["severity"], number> = { action: 0, warning: 1, info: 2, positive: 3 };
    rawInsights.sort((a, b) => sevOrder[a.severity] - sevOrder[b.severity]);
    const insights: HealthInsight[] = [];
    for (let pos = 0, i = 0; i < rawInsights.length && insights.length < 8; i++) {
        if (rawInsights[i].severity === "positive" && ++pos > 2) continue;
        insights.push(rawInsights[i]);
    }
    const leakStart = series[Math.max(0, series.length - 4)].start;
    const leakEnd = current.end;
    const leakCycles = Math.min(4, series.length);
    const catById = new Map(input.categories.map(c => [c.id, c.name]));
    const winExp = input.transactions.filter(t => t.kind === "expense" && t.date >= leakStart && t.date <= leakEnd);
    const smallTxs = winExp.filter(t => t.amount <= 50000);
    const leakTotal = smallTxs.reduce((s, t) => s + t.amount, 0);
    const leakShare = Math.round((100 * leakTotal) / Math.max(1, winExp.reduce((s, t) => s + t.amount, 0)));
    const byMerch = new Map<string, { name: string; count: number; total: number }>();
    const byCat = new Map<string, { category_name: string; count: number; total: number }>();
    for (const t of smallTxs) {
        const label = (t.description || "").trim() || "Tanpa catatan";
        const m = byMerch.get(label.toLowerCase()) || { name: label, count: 0, total: 0 };
        m.count += 1; m.total += t.amount; byMerch.set(label.toLowerCase(), m);
        const ck = t.category_id || "__none";
        const c = byCat.get(ck) || { category_name: (t.category_id && catById.get(t.category_id)) || "Tanpa kategori", count: 0, total: 0 };
        c.count += 1; c.total += t.amount; byCat.set(ck, c);
    }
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
            income_expected_source: null,
            bills_in_budget: 0,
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
                status:
                    remaining === 0
                        ? "achieved"
                        : g.target_date && g.target_date < todayIso
                          ? "overdue"
                          : !g.target_date
                            ? "no_deadline"
                            : g.monthly_suggestion && avgNet >= totalGoalsMonthly
                              ? "on_track"
                              : "behind",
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
            small_leaks: {
                threshold: 50000,
                count: smallTxs.length,
                total: leakTotal,
                monthly_average: Math.round(leakTotal / Math.max(1, leakCycles)),
                share_percent: leakShare,
                cycles: leakCycles,
                window_start: leakStart,
                window_end: leakEnd,
                top_merchants: Array.from(byMerch.values()).sort((a, b) => b.total - a.total).slice(0, 6),
                top_categories: Array.from(byCat.values()).sort((a, b) => b.total - a.total).slice(0, 5),
                recent_items: [...smallTxs]
                    .sort((a, b) => b.date.localeCompare(a.date))
                    .slice(0, 10)
                    .map(t => ({
                        transaction_id: t.id,
                        date: t.date,
                        name: t.description || "Tanpa catatan",
                        amount: t.amount,
                        category_name: (t.category_id && catById.get(t.category_id)) || "Tanpa kategori",
                    })),
            },
            weekday: { avg_weekend_daily: 0, avg_weekday_daily: 0, weekend_ratio: null },
            payday: { payday_day: null, post_payday_7d_avg: 0, avg_7d: 0, spike_ratio: null },
            subscriptions: [],
            anomalies: [],
            lifestyle_creep: { available: false },
        },
        budgets: demoBudgetWatch(budgets, todayIso, current.start, current.end),
        category_groups: demoGroups(input.categories, input.transactions, current.start, current.end),
        needs_wants: {
            cycles: recent.length,
            income_monthly_average: avgIncome,
            rows: (["need", "want", "saving"] as const).map(n => ({
                nature: n,
                monthly_average: 0,
                percent: null,
                target_percent: n === "need" ? 50 : n === "want" ? 30 : 20,
                status: "unknown" as const,
            })),
            unclassified_monthly_average: avgExpense,
            unclassified_percent: 100,
            classified: false,
        },
        insights,
    };
}
