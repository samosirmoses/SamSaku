/** Sandbox (demo mode) emulation of v3.6 planning endpoints: monthly budget overrides, month plan,
 *  bills overview, budget CRUD extras and category reorder. Loaded only through lib/demo.ts. */
import { descendantIds } from "./categoryTree";
import type { Budget, Category, Goal, RecurringBill, Transaction } from "./domain";
import type { BillsOverview, MonthPlan } from "./planTypes";

export type DemoPlanStore = {
    categories: Category[];
    transactions: Transaction[];
    budgetSpecs: { id: string; category_id: string; amount: number; rollover?: boolean }[];
    budgetOverrides?: Record<string, number>;
    monthPlans?: { cycle_start: string; expected_income: number }[];
    /** Setoran target bertanggal (meniru `reserves.created_on`): Tarik mengambil dari yang terbaru dulu. */
    goalDeposits?: { goal_id: string; date: string; amount: number }[];
};

const DAY_MS = 86_400_000;

function daysBetween(a: string, b: string): number {
    return Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / DAY_MS);
}

function todayJakarta(): string {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
}

function spentFor(tx: Transaction[], ids: Set<string>, expenseOf: (t: Transaction) => number): number {
    return tx.reduce((sum, t) => {
        if (t.splits?.length) {
            return sum + t.splits.filter(s => s.category_id && ids.has(s.category_id) && s.role !== "income").reduce((a, s) => a + s.amount, 0);
        }
        return t.category_id && ids.has(t.category_id) ? sum + expenseOf(t) : sum;
    }, 0);
}

export function computeDemoBudgets(
    store: DemoPlanStore,
    start: string,
    end: string,
    expenseOf: (t: Transaction) => number
): Budget[] {
    const inRange = store.transactions.filter(t => t.date >= start && t.date <= end);
    const budgeted = new Set(store.budgetSpecs.map(b => b.category_id));
    const total = Math.max(1, daysBetween(start, end) + 1);
    const now = todayJakarta();
    const elapsed = now < start ? 0 : now > end ? total : daysBetween(start, now) + 1;
    const remainingDays = now < start ? total : now > end ? 0 : daysBetween(now, end) + 1;
    const out: Budget[] = [];
    for (const b of store.budgetSpecs) {
        const cat = store.categories.find(c => c.id === b.category_id);
        if (!cat) continue;
        const childIds = descendantIds(store.categories, cat.id);
        const override = store.budgetOverrides?.[`${cat.id}|${start}`];
        const amount = override ?? b.amount;
        const spent = Math.max(0, spentFor(inRange, new Set([cat.id, ...childIds]), expenseOf));
        const status: Budget["status"] =
            amount <= 0 ? "paused" : spent > amount ? "over" : spent * 5 >= amount * 4 ? "warning" : "safe";
        const expected = Math.floor((amount * elapsed) / total);
        const projected = elapsed > 0 ? Math.floor((spent * total) / elapsed) : spent;
        let ancestor = cat.parent_id;
        let covered = false;
        while (ancestor) {
            if (budgeted.has(ancestor)) covered = true;
            ancestor = store.categories.find(c => c.id === ancestor)?.parent_id || null;
        }
        out.push({
            id: b.id,
            category_id: cat.id,
            category_name: cat.name,
            parent_id: cat.parent_id || null,
            amount,
            template_amount: b.amount,
            override_amount: override ?? null,
            carry_in: 0,
            rollover: Boolean(b.rollover),
            spent,
            remaining: amount - spent,
            percent: amount > 0 ? Math.round((100 * spent) / amount) : 0,
            status,
            expected_to_date: expected,
            projected,
            daily_allowance: remainingDays > 0 ? Math.floor(Math.max(0, amount - spent) / remainingDays) : 0,
            pace:
                status === "paused" ? "paused" : spent > amount ? "over" : elapsed > 0 && spent * 10 > expected * 11 && projected > amount ? "fast" : "on_track",
            covered_by_parent: covered,
            child_category_ids: childIds,
        });
    }
    return out.sort((a, b) => b.percent - a.percent);
}

export function computeDemoBillsOverview(bills: RecurringBill[]): BillsOverview {
    const active = bills.filter(b => b.active);
    const inst = active.filter(b => b.kind === "installment" && b.remaining_installments != null);
    const overdue = active.filter(b => b.status === "overdue");
    const soon = active.filter(b => b.status === "due_soon");
    const monthly = (b: RecurringBill) =>
        b.frequency === "weekly" ? Math.floor((b.amount * 52) / 12) : b.frequency === "yearly" ? Math.floor(b.amount / 12) : b.amount;
    const unpaid = active.reduce((s, b) => s + b.cycle_amount, 0);
    const paid = bills.reduce((s, b) => s + (b.paid_cycle_amount || 0), 0);
    return {
        active_count: active.length,
        paused_count: bills.filter(b => b.status === "paused").length,
        completed_count: bills.filter(b => b.status === "completed").length,
        monthly_equivalent_total: active.reduce((s, b) => s + monthly(b), 0),
        unpaid_cycle: unpaid,
        paid_cycle: paid,
        cycle_total: unpaid + paid,
        overdue_count: overdue.length,
        overdue_amount: overdue.reduce((s, b) => s + b.amount, 0),
        due_soon_count: soon.length,
        due_soon_amount: soon.reduce((s, b) => s + b.amount, 0),
        installment_remaining: inst.reduce((s, b) => s + (b.remaining_installments || 0) * b.amount, 0),
        installment_count: inst.length,
    };
}

function expectedIncome(store: DemoPlanStore, start: string) {
    const rows = (store.monthPlans || []).filter(p => p.cycle_start <= start).sort((a, b) => b.cycle_start.localeCompare(a.cycle_start));
    if (!rows.length) return null;
    return { amount: rows[0].expected_income, source: rows[0].cycle_start === start ? "month" : "template" } as const;
}

/** Catat setoran (`delta > 0`) atau tarikan (`delta < 0`, dari setoran terbaru dulu) target demo. */
export function noteDemoGoalMove<T extends DemoPlanStore>(store: T, goalId: string, delta: number): T {
    const deposits = [...(store.goalDeposits || [])];
    if (delta > 0) deposits.push({ goal_id: goalId, date: todayJakarta(), amount: delta });
    let left = -delta;
    for (let i = deposits.length - 1; i >= 0 && left > 0; i--) {
        if (deposits[i].goal_id !== goalId) continue;
        const take = Math.min(deposits[i].amount, left);
        deposits[i] = { ...deposits[i], amount: deposits[i].amount - take };
        left -= take;
    }
    store.goalDeposits = deposits.filter(d => d.amount > 0);
    return store;
}

/** Sama dengan backend `_goal_payload(cycle=...)`: setoran siklus ini, atau saran setoran sebelum setoran itu. */
function demoCycleSavings(store: DemoPlanStore, goals: Goal[], start: string, end: string): { plan: number; setAside: number } {
    const today = todayJakarta();
    let plan = 0;
    let setAside = 0;
    for (const g of goals) {
        const kept = (store.goalDeposits || [])
            .filter(d => d.goal_id === g.id && d.date >= start && d.date <= end)
            .reduce((s, d) => s + d.amount, 0);
        const inCycle = Math.min(kept, g.reserved);
        let cyclePlan = inCycle;
        const remainingBefore = Math.max(0, g.target - (g.reserved - inCycle));
        if (g.target_date && remainingBefore > 0) {
            const days = daysBetween(today, g.target_date.slice(0, 10));
            const months = days > 0 ? Math.max(1, Math.ceil(days / 30)) : 1;
            cyclePlan = Math.max(cyclePlan, Math.ceil(remainingBefore / months));
        }
        plan += cyclePlan;
        setAside += inCycle;
    }
    return { plan, setAside };
}

export function computeDemoMonthPlan(
    store: DemoPlanStore,
    args: { start: string; end: string; budgets: Budget[]; bills: RecurringBill[]; goals: Goal[]; income: number; expense: number }
): MonthPlan {
    const lines = args.budgets.filter(b => !b.covered_by_parent && b.status !== "paused");
    const tree = new Set(lines.flatMap(b => [b.category_id, ...(b.child_category_ids || [])]));
    let bills = 0;
    let inBudget = 0;
    for (const b of args.bills) {
        const planned = (b.active ? b.cycle_amount : 0) + (b.paid_cycle_amount || 0);
        if (planned <= 0) continue;
        if (b.category_id && tree.has(b.category_id)) inBudget += planned;
        else bills += planned;
    }
    const { plan: savings, setAside } = demoCycleSavings(store, args.goals, args.start, args.end);
    const budgetsTotal = lines.reduce((s, b) => s + b.amount, 0);
    const exp = expectedIncome(store, args.start);
    const basis = exp ? exp.amount : args.income;
    const committed = bills + savings + budgetsTotal;
    const unallocated = basis - committed;
    return {
        start: args.start,
        end: args.end,
        expected_income: exp ? exp.amount : null,
        expected_income_source: exp ? exp.source : "none",
        actual_income: args.income,
        actual_expense: args.expense,
        income_basis: exp ? "expected" : "actual",
        income_basis_amount: basis,
        income_gap: exp ? args.income - exp.amount : null,
        bills_total: bills,
        bills_in_budget: inBudget,
        savings_total: savings,
        savings_set_aside: setAside,
        budgets_total: budgetsTotal,
        budgets_spent: lines.reduce((s, b) => s + b.spent, 0),
        committed_total: committed,
        unallocated,
        status: unallocated < 0 ? "deficit" : unallocated === 0 ? "balanced" : "surplus",
    };
}

/** Returns `undefined` when the route is not a v3.6 planning route. */
export function handleDemoPlanRoute(
    store: DemoPlanStore,
    pathname: string,
    method: string,
    body: Record<string, unknown>,
    save: () => void
): unknown {
    if (pathname === "/month-plan" && method === "PUT") {
        const start = String(body.cycle_start || "");
        const rest = (store.monthPlans || []).filter(p => p.cycle_start !== start);
        store.monthPlans = body.expected_income == null ? rest : [...rest, { cycle_start: start, expected_income: Number(body.expected_income) }];
        save();
        return { cycle_start: start };
    }
    if (pathname === "/budgets/month" && method === "PUT") {
        const key = `${body.category_id}|${body.cycle_start}`;
        const overrides = { ...(store.budgetOverrides || {}) };
        if (body.amount == null) delete overrides[key];
        else overrides[key] = Number(body.amount);
        if (body.amount != null && !store.budgetSpecs.some(b => b.category_id === body.category_id)) {
            store.budgetSpecs.push({ id: "b-" + Date.now(), category_id: String(body.category_id), amount: Math.max(1, Number(body.amount)) });
        }
        store.budgetOverrides = overrides;
        save();
        return { category_id: body.category_id, amount: body.amount ?? null };
    }
    if (pathname === "/budgets/suggestions" && method === "GET") return [];
    if (pathname.startsWith("/budgets/") && method === "PATCH") {
        const id = decodeURIComponent(pathname.slice("/budgets/".length));
        const row = store.budgetSpecs.find(b => b.id === id);
        if (!row) throw new Error("Anggaran tidak ditemukan.");
        if (body.amount != null) row.amount = Number(body.amount);
        if (body.rollover != null) row.rollover = Boolean(body.rollover);
        save();
        return row;
    }
    if (pathname === "/categories/reorder" && method === "POST") {
        const ids = (body.ids as string[]) || [];
        ids.forEach((id, i) => {
            const c = store.categories.find(x => x.id === id);
            if (c) c.sort_order = i + 1;
        });
        save();
        return store.categories;
    }
    return undefined;
}
