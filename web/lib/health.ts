/** Types for GET /v1/analytics/health (Kesehatan Keuangan). */
export type HealthGrade = "good" | "fair" | "poor" | "unknown";
export type HealthSeverity = "action" | "warning" | "info" | "positive";

export type HealthCoverage = {
    month: string;
    income_basis: "expected" | "actual" | "average" | "none";
    income_expected_source: "month" | "template" | null;
    income_actual: number;
    income_average: number;
    income_planned: number;
    bills_fixed: number;
    bills_installments: number;
    bills_in_budget: number;
    budgets_flexible: number;
    goals_monthly: number;
    commitments_total: number;
    leftover: number;
    coverage_percent: number | null;
    status: "covered" | "tight" | "deficit" | "no_income";
    spent_so_far: number;
};

export type HealthRatioBreakdown = {
    numerator: number;
    denominator: number;
    numerator_scope: "balance" | "activity";
    denominator_scope: "activity";
};

export type HealthRatio = {
    id: "saving_rate" | "debt_ratio" | "fixed_cost_ratio" | "emergency_fund";
    value: number | null;
    unit: "percent" | "months";
    target: string;
    grade: HealthGrade;
    breakdown?: HealthRatioBreakdown | null;
};

export type BillOccurrence = {
    bill_id: string;
    name: string;
    kind: "bill" | "installment";
    amount: number;
    date: string;
    overdue: boolean;
};

export type HealthBills = {
    active_count: number;
    monthly_total: number;
    monthly_fixed: number;
    monthly_installments: number;
    yearly_sinking_monthly: number;
    installment_outstanding: number;
    installment_payoffs: {
        bill_id: string;
        name: string;
        remaining_installments: number;
        remaining_amount: number;
        payoff_date: string;
    }[];
    upcoming_30d: BillOccurrence[];
    upcoming_30d_total: number;
    overdue_total: number;
};

export type HealthGoal = {
    id: string;
    name: string;
    target: number;
    reserved: number;
    percent: number;
    remaining: number;
    target_date: string | null;
    monthly_suggestion: number | null;
    status: "achieved" | "on_track" | "behind" | "overdue" | "no_deadline";
    eta_months: number | null;
};

export type HealthForecast = {
    days: number;
    start_balance: number;
    avg_daily_spend: number;
    payday_day: number | null;
    expected_income: number;
    end_balance: number;
    min_balance: number;
    min_date: string;
    first_negative_date: string | null;
    series: { date: string; balance: number; income: number; bills: number }[];
};

export type SmallLeaksData = {
    threshold: number;
    count: number;
    total: number;
    monthly_average: number;
    share_percent: number;
    cycles?: number;
    window_start?: string | null;
    window_end?: string | null;
    top_merchants?: { name: string; count: number; total: number }[];
    top_categories?: { category_name: string; count: number; total: number }[];
    recent_items?: {
        transaction_id: string;
        date: string;
        name: string;
        category_name: string;
        amount: number;
    }[];
};

export type HealthPatterns = {
    small_leaks: SmallLeaksData;
    weekday: { avg_weekend_daily: number; avg_weekday_daily: number; weekend_ratio: number | null };
    payday: { payday_day: number | null; post_payday_7d_avg: number; avg_7d: number; spike_ratio: number | null };
    subscriptions: {
        name: string;
        category_id: string | null;
        category_name: string;
        amount: number;
        occurrences: number;
        last_date: string;
        last_transaction_id: string;
    }[];
    anomalies: {
        transaction_id: string;
        date: string;
        name: string;
        category_name: string;
        amount: number;
        typical_amount: number;
        multiple: number;
    }[];
    lifestyle_creep:
        | { available: false }
        | {
              available: true;
              expense_growth_percent: number;
              income_growth_percent: number | null;
              creeping: boolean;
          };
};

export type HealthBudgetWatch = {
    category_id: string;
    category_name: string;
    parent_id: string | null;
    covered_by_parent: boolean;
    amount: number;
    spent: number;
    remaining: number;
    percent: number;
    projected: number;
    daily_allowance: number;
    state: "over" | "will_overrun" | "ok";
    overrun_date: string | null;
    history_cycles: number;
    history_over_count: number;
    history_avg_spent: number | null;
};

export type HealthCategoryGroup = {
    category_id: string;
    name: string;
    icon: string | null;
    spent: number;
    avg_spent: number;
    change_percent: number | null;
    budget: number | null;
    share_percent: number;
    children: { category_id: string; name: string; spent: number }[];
};

export type HealthNeedsWants = {
    cycles: number;
    income_monthly_average: number;
    rows: {
        nature: "need" | "want" | "saving";
        monthly_average: number;
        percent: number | null;
        target_percent: number;
        status: HealthGrade;
    }[];
    unclassified_monthly_average: number;
    unclassified_percent: number;
    classified: boolean;
};

export type HealthInsight = {
    id: string;
    severity: HealthSeverity;
    title: string;
    detail: string;
    action_page?: string;
    action_tab?: string;
    action_label?: string;
};

export type HealthData = {
    as_of: string;
    month: string;
    cycle_start: string;
    cycle_end: string;
    history_cycles: number;
    score: number | null;
    coverage: HealthCoverage;
    ratios: HealthRatio[];
    bills: HealthBills;
    goals: HealthGoal[];
    forecast: HealthForecast;
    patterns: HealthPatterns;
    budgets: HealthBudgetWatch[];
    category_groups: HealthCategoryGroup[];
    needs_wants: HealthNeedsWants;
    insights: HealthInsight[];
};

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

/** "2026-07-15" → "15 Jul" (or "15 Jul 27" when the year differs from the current one). */
export function shortDate(iso: string, withYear = false): string {
    const [y, m, d] = iso.split("-").map(Number);
    const base = `${d} ${SHORT_MONTHS[(m || 1) - 1] || ""}`;
    return withYear ? `${base} ${String(y).slice(-2)}` : base;
}

export const GRADE_LABEL: Record<HealthGrade, string> = {
    good: "Sehat",
    fair: "Perlu perhatian",
    poor: "Waspada",
    unknown: "Belum cukup data",
};

export const COVERAGE_STATUS: Record<
    HealthCoverage["status"],
    { label: string; summary: string; tone: HealthGrade }
> = {
    covered: {
        label: "Tertutup",
        summary: "Pemasukan menutup seluruh tagihan, anggaran, dan setoran target.",
        tone: "good",
    },
    tight: {
        label: "Ketat",
        summary: "Sisa rencana kurang dari 5% pemasukan. Sisakan ruang jaga-jaga untuk belanja tak terduga.",
        tone: "fair",
    },
    deficit: {
        label: "Defisit",
        summary: "Total rencana melebihi pemasukan. Kecilkan anggaran atau tunda sebagian target.",
        tone: "poor",
    },
    no_income: {
        label: "Belum ada pemasukan",
        summary: "Belum ada rencana atau riwayat pemasukan untuk membandingkan komitmen bulanan.",
        tone: "unknown",
    },
};

export const COVERAGE_INCOME_BASIS: Record<HealthCoverage["income_basis"], string> = {
    expected: "Dari Rencana Bulan Ini",
    actual: "Dari pemasukan aktual siklus ini",
    average: "Dari rata-rata 3 siklus terakhir",
    none: "Belum ada data pemasukan",
};

export type RecommendationGroupKey = "action" | "attention" | "positive";

export type RecommendationGroup = {
    key: RecommendationGroupKey;
    label: "Perlu tindakan" | "Perhatikan" | "Kabar baik";
    items: HealthInsight[];
};

export function groupHealthInsights(insights: HealthInsight[]): RecommendationGroup[] {
    const groups: RecommendationGroup[] = [
        { key: "action", label: "Perlu tindakan", items: [] },
        { key: "attention", label: "Perhatikan", items: [] },
        { key: "positive", label: "Kabar baik", items: [] },
    ];
    for (const item of insights) {
        if (item.severity === "action") groups[0].items.push(item);
        else if (item.severity === "positive") groups[2].items.push(item);
        else groups[1].items.push(item);
    }
    return groups.filter(g => g.items.length > 0);
}
