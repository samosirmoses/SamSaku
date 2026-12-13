/** Types for the v3.6 planning features: month plan, bills overview and budget pacing extras. */

export type BudgetPace = "on_track" | "fast" | "over" | "paused";

export type MonthPlan = {
    start: string;
    end: string;
    expected_income: number | null;
    expected_income_source: "month" | "template" | "none";
    actual_income: number;
    actual_expense: number;
    income_basis: "expected" | "actual";
    income_basis_amount: number;
    income_gap: number | null;
    bills_total: number;
    bills_in_budget: number;
    savings_total: number;
    /** Setoran nyata ke target di siklus ini (masih tersimpan). Bagian dari `savings_total`. */
    savings_set_aside?: number;
    budgets_total: number;
    budgets_spent: number;
    committed_total: number;
    unallocated: number;
    status: "surplus" | "balanced" | "deficit";
};

export type BillsOverview = {
    active_count: number;
    paused_count: number;
    completed_count: number;
    monthly_equivalent_total: number;
    unpaid_cycle: number;
    paid_cycle: number;
    cycle_total: number;
    overdue_count: number;
    overdue_amount: number;
    due_soon_count: number;
    due_soon_amount: number;
    installment_remaining: number;
    installment_count: number;
};

export type BudgetSuggestion = {
    category_id: string;
    category_name: string;
    parent_id?: string | null;
    average: number;
    suggested_amount: number;
};

export type CategoryNature = "need" | "want" | "saving";

export const NATURE_LABELS: Record<CategoryNature, string> = {
    need: "Kebutuhan",
    want: "Keinginan",
    saving: "Tabungan/Investasi",
};
