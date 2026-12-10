import { descendantIds } from "./categoryTree";
import type { BillsOverview, BudgetPace, CategoryNature, MonthPlan } from "./planTypes";
import {
    compactMoney,
    formatDots,
    formatRelativeSync,
    formatSignedDots,
    fullDate,
    generateUUID,
    money,
    monthLabel,
    parseDigits,
    parseSignedDigits,
    parseSignedDigitsOrNull,
    shortDate,
} from "./format";

export {
    compactMoney,
    formatDots,
    formatRelativeSync,
    formatSignedDots,
    fullDate,
    generateUUID,
    money,
    monthLabel,
    parseDigits,
    parseSignedDigits,
    parseSignedDigitsOrNull,
    shortDate,
};

export type Account = {
    id: string;
    code: string;
    name: string;
    kind?: string;
    account_number?: string | null;
    opening_date?: string | null;
    opening_balance?: number | null;
    balance?: number | null;
    reserved?: number;
    free_balance?: number | null;
    tx_count?: number;
    is_asset?: boolean;
    cost_basis?: number | null;
    market_value?: number | null;
    unrealized_gain?: number | null;
    valuation_date?: string | null;
};

export type AssetValuation = {
    id: string;
    account_id: string;
    valued_at: string;
    market_value: number;
    note?: string;
    created_at?: string;
};

export type TrendsCyclePoint = {
    month: string;
    start: string;
    end: string;
    income: number;
    expense: number;
    net: number;
    saving_rate: number;
};

export type CategoryTrendNode = {
    category_id?: string;
    parent_id?: string | null;
    depth?: number;
    name: string;
    icon?: string | null;
    total: number;
    average?: number;
    change_percent?: number | null;
    series: number[];
    children?: CategoryTrendNode[];
};

export type TrendsData = {
    cycles: number;
    anchor_month: string;
    monthly_start_day: number;
    series: TrendsCyclePoint[];
    category_trends: CategoryTrendNode[];
    net_worth_series: {
        month: string;
        as_of?: string;
        liquid_balance: number;
        asset_balance: number;
        net_worth: number;
    }[];
    averages: {
        income: number;
        expense: number;
        saving_rate: number;
        cycles_counted: number;
    };
    projection: {
        month: string;
        is_current_cycle: boolean;
        days_total: number;
        days_elapsed: number;
        days_remaining: number;
        current_income: number;
        current_expense: number;
        unpaid_bills_cycle: number;
        avg_daily_expense: number;
        projected_expense: number;
        projected_net: number;
        current_liquid_balance: number;
        projected_end_liquid: number;
    };
};

export function maskAccountNumber(num?: string | null): string {
    if (!num) return "";
    const digits = num.replace(/\D/g, "");
    if (digits.length < 4) return "";
    return `•••• ${digits.slice(-4)}`;
}

export type AuthUser = {
    id: string;
    email: string;
    username: string;
    display_name: string;
    role: "admin" | "member";
    active?: boolean;
    has_telegram?: boolean;
    created_at?: string | null;
};

export type Category = {
    id: string;
    code: string;
    name: string;
    kind: "income" | "expense";
    icon?: string | null;
    archived?: boolean;
    parent_id?: string | null;
    sort_order?: number;
    nature?: CategoryNature | null;
};

export type Transaction = {
    id: string;
    date: string;
    kind: "income" | "expense" | "transfer" | "refund";
    account_id: string;
    to_account_id?: string | null;
    amount: number;
    fee?: number;
    description: string;
    category_id?: string | null;
    account_name?: string;
    to_account_name?: string | null;
    category_name?: string | null;
    original_id?: string | null;
    source?: string;
    source_ref?: string | null;
    pending?: boolean;
    pending_error?: string | null;
    splits?: {
        category_id: string | null;
        category_name?: string | null;
        amount: number;
        role: string;
    }[];
};

export type Review = {
    id: string;
    source: string;
    text: string;
    status: string;
    parsed?: {
        kind?: Transaction["kind"];
        account_id?: string;
        to_account_id?: string;
        fee?: number;
        date?: string;
        description?: string;
        merchant?: string;
        amount?: number;
        category_id?: string;
    };
    occurred_at?: string;
};

export type Budget = {
    id: string;
    category_id: string;
    category_name: string;
    amount: number;
    spent: number;
    remaining: number;
    percent: number;
    status: "safe" | "warning" | "over" | "paused";
    parent_id?: string | null;
    template_amount?: number;
    override_amount?: number | null;
    carry_in?: number;
    rollover?: boolean;
    expected_to_date?: number;
    projected?: number;
    flexible_projected?: number;
    daily_allowance?: number;
    pace?: BudgetPace;
    overrun_date?: string | null;
    overrun_state?: "over" | "will_overrun" | "ok";
    covered_by_parent?: boolean;
    child_category_ids?: string[];
};

export type BudgetHistoryData = {
    category_id: string;
    category_name: string;
    cycles: number;
    avg_spent: number;
    budgeted_cycles: number;
    over_count: number | null;
    items: {
        month: string;
        start: string;
        end: string;
        spent: number;
        budget_amount: number | null;
    }[];
};

export type GoalAllocation = {
    account_id: string;
    account_name: string;
    amount: number;
};

export type Goal = {
    id: string;
    name: string;
    target: number;
    reserved: number;
    target_date?: string | null;
    remaining_target?: number;
    percent?: number;
    monthly_suggestion?: number | null;
    allocations?: GoalAllocation[];
};

export type SchemeRule = {
    name: string;
    mode: "fixed" | "percent" | "remainder";
    value: number;
    category_ids: string[];
    goal_id?: string | null;
    rollover?: boolean;
};

export type Scheme = {
    id: string;
    code: string;
    name: string;
    cycle_day: number;
    rules: SchemeRule[];
    pots?: { name: string; allocated: number; used: number; remaining: number }[];
};

export type SchemePreview = {
    basis: number;
    remaining: number;
    applicable: boolean;
    items: { name: string; amount: number }[];
    revision: string;
};

export type AccountReconcileResult = {
    changed: boolean;
    mode: "transaction" | "opening_balance";
    delta: number;
    previous_balance: number | null;
    balance: number | null;
    transaction_id: string | null;
};

export type RecurringBill = {
    id: string;
    name: string;
    amount: number;
    frequency: "monthly" | "weekly" | "yearly";
    due_day: number;
    next_due_date: string;
    account_id?: string | null;
    account_name?: string | null;
    category_id?: string | null;
    category_name?: string | null;
    kind: "bill" | "installment";
    total_installments?: number | null;
    paid_installments: number;
    remaining_installments?: number | null;
    auto_post: boolean;
    remind_days_before: number;
    active: boolean;
    note?: string;
    days_until_due: number;
    status: "overdue" | "due_soon" | "upcoming" | "paused" | "completed";
    due_in_cycle: boolean;
    cycle_occurrences: number;
    cycle_amount: number;
    last_paid_date?: string | null;
    last_reminded_at?: string | null;
    paid_cycle_count?: number;
    paid_cycle_amount?: number;
    monthly_equivalent?: number;
};

export type CyclePacing = {
    as_of?: string;
    days_total: number;
    days_elapsed: number;
    days_remaining: number;
    elapsed_percent: number;
    total_budget: number;
    total_budget_spent: number;
    budget_remaining: number;
    budget_spent_percent: number;
    unpaid_bills_cycle?: number;
    /** Unpaid bills whose category is inside a budget (the only ones reserved from the budget pace). */
    unpaid_bills_in_budget?: number;
    safe_daily_allowance: number;
    allowance_basis: "budget" | "income" | "none";
    pacing_status: "on_track" | "ahead" | "over" | "no_budget";
};

export type CategoryDelta = {
    name: string;
    current: number;
    previous: number;
    delta: number;
    percent_change: number;
};

export type WealthOverview = {
    liquid_balance: number;
    reserved_balance: number;
    unpaid_bills_cycle: number;
    free_liquid_balance: number;
    asset_balance: number;
    asset_cost_basis?: number;
    unrealized_gain?: number;
    net_worth: number;
    unconfigured_accounts: number;
};

export type UnbudgetedCategory = {
    category_id: string;
    category_name: string;
    parent_id?: string | null;
    spent: number;
    suggested_amount: number;
};

export type SmartInsight = {
    id: string;
    severity: "action" | "warning" | "positive" | "info";
    title: string;
    detail: string;
    action_page: "home" | "transactions" | "budgets" | "stats" | "masters" | "settings";
    action_tab?: string;
    action_label?: string;
};

export type MerchantRule = {
    id: string;
    code: string;
    name: string;
    default_category_id: string | null;
    category_name?: string | null;
    category_kind?: "expense" | "income" | null;
    aliases: string[];
};

export type CategoryHint = {
    kind: "expense" | "income";
    category_id: string;
    category_name: string;
    pattern: string;
    source?: "learned" | "default";
};

export type Settings = {
    monthly_start_day: number;
    weekly_start_day: number;
    default_account_id?: string | null;
};

export type Summary = {
    start?: string;
    end?: string;
    income: number;
    expense: number;
    net: number;
    categories: {
        name: string;
        amount: number;
    }[];
    income_categories?: {
        name: string;
        amount: number;
    }[];
    budgets?: Budget[];
    budget_alerts?: Budget[];
    unbudgeted_categories?: UnbudgetedCategory[];
    pacing?: CyclePacing;
    wealth_overview?: WealthOverview;
    smart_insights?: SmartInsight[];
    category_deltas?: CategoryDelta[];
    previous?: {
        start: string;
        end: string;
        income: number;
        expense: number;
        net: number;
        income_same_period?: number;
        expense_same_period?: number;
        daily_expense?: number[];
        by_category_id?: Record<string, number>;
        by_category_id_same_period?: Record<string, number>;
        income_by_category_id?: Record<string, number>;
    } | null;
    accounts?: Account[];
    reviews: number;
    partial_history?: boolean;
    transactions?: Transaction[];
};

export type Data = {
    month?: string;
    accounts: Account[];
    categories: Category[];
    transactions: Transaction[];
    reviews: Review[];
    budgets: Budget[];
    unbudgeted_categories?: UnbudgetedCategory[];
    goals?: Goal[];
    recurring_bills?: RecurringBill[];
    bills_overview?: BillsOverview;
    month_plan?: MonthPlan;
    merchants?: MerchantRule[];
    wealth_overview?: WealthOverview;
    smart_insights?: SmartInsight[];
    category_hints?: CategoryHint[];
    settings: Settings;
    summary: Summary;
    connections?: {
        source: string;
        last_received_at: string | null;
    }[];
};

export function today(): string {
    return new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Jakarta",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).format(new Date());
}

function daysInMonth(year: number, month1Based: number): number {
    return new Date(year, month1Based, 0).getDate();
}

function fmtIso(y: number, m: number, d: number): string {
    return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function period(month: string, startDay = 1): { start: string; end: string } {
    const [y, m] = month.split("-").map(Number);
    const clampedStart = Math.max(1, Math.min(31, startDay || 1));
    if (clampedStart === 1) {
        const last = daysInMonth(y, m);
        return { start: fmtIso(y, m, 1), end: fmtIso(y, m, last) };
    }
    if (clampedStart >= 15) {
        const prevY = m === 1 ? y - 1 : y;
        const prevM = m === 1 ? 12 : m - 1;
        const actualStartDay = Math.min(clampedStart, daysInMonth(prevY, prevM));
        const start = fmtIso(prevY, prevM, actualStartDay);
        const endCycleStartDay = Math.min(clampedStart, daysInMonth(y, m));
        const endDate = new Date(y, m - 1, endCycleStartDay, 12, 0, 0);
        endDate.setDate(endDate.getDate() - 1);
        const end = fmtIso(endDate.getFullYear(), endDate.getMonth() + 1, endDate.getDate());
        return { start, end };
    }
    const actualStartDay = Math.min(clampedStart, daysInMonth(y, m));
    const start = fmtIso(y, m, actualStartDay);
    const nextY = m === 12 ? y + 1 : y;
    const nextM = m === 12 ? 1 : m + 1;
    const nextCycleStartDay = Math.min(clampedStart, daysInMonth(nextY, nextM));
    const nextStartDate = new Date(nextY, nextM - 1, nextCycleStartDay, 12, 0, 0);
    nextStartDate.setDate(nextStartDate.getDate() - 1);
    const end = fmtIso(nextStartDate.getFullYear(), nextStartDate.getMonth() + 1, nextStartDate.getDate());
    return { start, end };
}

export function cycleMonthForDate(isoDate: string, startDay = 1): string {
    const clean = isoDate.slice(0, 10);
    const [y, m, d] = clean.split("-").map(Number);
    const base = `${y}-${String(m).padStart(2, "0")}`;
    const clampedStart = Math.max(1, Math.min(31, startDay || 1));
    if (clampedStart === 1) return base;
    const boundaryDay = Math.min(clampedStart, daysInMonth(y, m));
    if (clampedStart >= 15) {
        return d >= boundaryDay ? shiftMonth(base, 1) : base;
    }
    return d < boundaryDay ? shiftMonth(base, -1) : base;
}

export function periodRangeLabel(month: string, startDay = 1): string {
    const { start, end } = period(month, startDay);
    const s = new Date(start + "T12:00:00");
    const e = new Date(end + "T12:00:00");
    const sameYear = s.getFullYear() === e.getFullYear();
    const sStr = s.toLocaleDateString("id-ID", {
        day: "numeric",
        month: "short",
        ...(sameYear ? {} : { year: "numeric" }),
    });
    const eStr = e.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
    return `${sStr} – ${eStr}`;
}

export function shiftMonth(month: string, delta: number): string {
    const [y, m] = month.split("-").map(Number);
    const total = y * 12 + (m - 1) + delta;
    const ny = Math.floor(total / 12);
    const nm = (total % 12) + 1;
    return `${ny}-${String(nm).padStart(2, "0")}`;
}

export function categoryMatches(t: Transaction, name: string, categories: Category[]): boolean {
    if (!name) return true;
    const selectedCat = categories.find(c => c.name === name);
    const acceptedNames = new Set<string>([name]);
    if (selectedCat) {
        const ids = new Set(descendantIds(categories, selectedCat.id));
        for (const c of categories) {
            if (ids.has(c.id)) acceptedNames.add(c.name);
        }
    }
    if (t.splits?.length) {
        return t.splits.some(s =>
            acceptedNames.has(
                s.role === "fee"
                    ? "Biaya admin"
                    : categories.find(c => c.id === s.category_id)?.name || "Belum dikategorikan"
            )
        );
    }
    return acceptedNames.has(
        t.category_name || categories.find(c => c.id === t.category_id)?.name || "Belum dikategorikan"
    );
}

export const kindLabels: Record<Transaction["kind"], string> = {
    expense: "Pengeluaran",
    income: "Pemasukan",
    transfer: "Transfer",
    refund: "Refund",
};

export const accountKindLabels: Record<string, string> = {
    bank: "Rekening bank",
    ewallet: "Dompet digital",
    "e-wallet": "Dompet digital",
    cash: "Tunai",
    wallet: "Dompet",
    investment: "Investasi",
    gold: "Emas",
    deposit: "Deposito",
    asset: "Aset",
};

export const ASSET_ACCOUNT_KINDS = new Set(["investment", "gold", "deposit", "asset"]);

export function isAssetAccount(a: Pick<Account, "kind">): boolean {
    return ASSET_ACCOUNT_KINDS.has((a.kind || "wallet").toLowerCase());
}

export const weekdayNames = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
export const weekdayShort = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];

export function expense(t: Transaction): number {
    return t.kind === "expense" ? t.amount : t.kind === "refund" ? -t.amount : t.kind === "transfer" ? t.fee || 0 : 0;
}

export function income(t: Transaction): number {
    return t.kind === "income" ? t.amount : 0;
}

export function matchCategoryClient(
    text: string,
    categories: Category[],
    transactions: Transaction[],
    kind: "expense" | "income" = "expense",
    hints: CategoryHint[] = []
): string {
    const activeCats = categories.filter(c => c.kind === kind && !c.archived);
    if (!activeCats.length) return "";
    const hay = text.trim().toLowerCase();
    if (hay.length < 2) return "";

    // 1. Highest priority: auto-learned merchant dictionary rules from backend
    for (const hint of hints) {
        if (hint.source !== "learned" || hint.kind !== kind) continue;
        if (!activeCats.some(c => c.id === hint.category_id)) continue;
        try {
            if (new RegExp(hint.pattern, "i").test(hay)) {
                return hint.category_id;
            }
        } catch {}
    }

    for (const tx of transactions) {
        if (tx.kind === kind && tx.category_id && tx.description) {
            const d = tx.description.trim().toLowerCase();
            if (d.length >= 3 && (hay.includes(d) || d.includes(hay)) && activeCats.some(c => c.id === tx.category_id)) {
                return tx.category_id;
            }
        }
    }

    for (const c of activeCats) {
        const words = c.name
            .toLowerCase()
            .split(/[^a-z0-9]+/)
            .filter(w => w.length >= 4);
        if (words.some(w => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(hay))) {
            return c.id;
        }
    }

    for (const hint of hints) {
        if (hint.source === "learned" || hint.kind !== kind) continue;
        if (!activeCats.some(c => c.id === hint.category_id)) continue;
        try {
            if (new RegExp(hint.pattern, "i").test(hay)) {
                return hint.category_id;
            }
        } catch {}
    }
    return "";
}

export function inferCategoryClient(
    text: string,
    categories: Category[],
    transactions: Transaction[],
    hints: CategoryHint[] = []
): string {
    const expenseCats = categories.filter(c => c.kind === "expense" && !c.archived);
    if (!expenseCats.length) return "";
    return matchCategoryClient(text, categories, transactions, "expense", hints) || expenseCats[0].id;
}

export function frequentCategories(
    categories: Category[],
    transactions: Transaction[],
    kind: "expense" | "income",
    selectedId?: string,
    limit = 7
): Category[] {
    const active = categories.filter(c => !c.archived && c.kind === kind);
    if (active.length <= limit) return active;

    const counts = new Map<string, { count: number; lastIdx: number }>();
    transactions.forEach((tx, idx) => {
        if (tx.kind !== kind) return;
        const ids = tx.splits?.length
            ? tx.splits.filter(s => s.role !== "fee" && s.category_id).map(s => s.category_id as string)
            : tx.category_id
              ? [tx.category_id]
              : [];
        for (const cid of ids) {
            const prev = counts.get(cid);
            if (prev) {
                prev.count += 1;
            } else {
                counts.set(cid, { count: 1, lastIdx: idx });
            }
        }
    });

    const ranked = [...active].sort((a, b) => {
        const sa = counts.get(a.id);
        const sb = counts.get(b.id);
        if (sa && sb) {
            if (sb.count !== sa.count) return sb.count - sa.count;
            return sa.lastIdx - sb.lastIdx;
        }
        if (sa) return -1;
        if (sb) return 1;
        if (!a.parent_id && b.parent_id) return -1;
        if (a.parent_id && !b.parent_id) return 1;
        return a.name.localeCompare(b.name, "id");
    });

    const picked = ranked.slice(0, limit);
    if (selectedId && !picked.some(c => c.id === selectedId)) {
        const current = active.find(c => c.id === selectedId);
        if (current) {
            return [current, ...picked.slice(0, Math.max(0, limit - 1))];
        }
    }
    return picked;
}
