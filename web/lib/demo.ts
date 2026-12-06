import {
    Account,
    AssetValuation,
    Budget,
    Category,
    CategoryDelta,
    CategoryHint,
    CyclePacing,
    Data,
    Goal,
    MerchantRule,
    RecurringBill,
    Scheme,
    SchemeRule,
    Settings,
    SmartInsight,
    Summary,
    Transaction,
    TrendsData,
    UnbudgetedCategory,
    WealthOverview,
    cycleMonthForDate,
    expense,
    inferCategoryClient,
    isAssetAccount,
    money,
    period,
    shiftMonth,
    today,
} from "./domain";

import { computeDemoHealth } from "./demoHealth";

const STORAGE_KEY = "samsaku-demo-store-v3";

type DemoBillRecord = {
    id: string;
    name: string;
    amount: number;
    frequency: "monthly" | "weekly" | "yearly";
    due_day: number;
    next_due_date: string;
    account_id: string | null;
    category_id: string | null;
    kind: "bill" | "installment";
    total_installments: number | null;
    paid_installments: number;
    auto_post: boolean;
    remind_days_before: number;
    active: boolean;
    note: string;
    last_paid_date?: string | null;
};

type DemoStore = {
    accounts: Account[];
    categories: Category[];
    transactions: Transaction[];
    budgetSpecs: { id: string; category_id: string; amount: number }[];
    goals?: Goal[];
    goalAllocations?: { goal_id: string; account_id: string; amount: number }[];
    schemes?: Scheme[];
    recurringBills?: DemoBillRecord[];
    merchants?: MerchantRule[];
    valuations?: AssetValuation[];
    settings: Settings;
};

function defaultDemoMerchants(): MerchantRule[] {
    return [
        {
            id: "merch-tuku",
            code: "learn-tuku",
            name: "Kopi Tuku",
            default_category_id: "food",
            aliases: ["kopi tuku", "tuku"],
        },
        {
            id: "merch-spbu",
            code: "learn-spbu",
            name: "SPBU Pertamina",
            default_category_id: "transport",
            aliases: ["spbu pertamina", "pertamax"],
        },
    ];
}

function offsetIsoDate(baseIso: string, deltaDays: number): string {
    const d = new Date(baseIso + "T12:00:00");
    d.setDate(d.getDate() + deltaDays);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function advanceDemoDueDate(iso: string, freq: "monthly" | "weekly" | "yearly", dueDay: number): string {
    const [y, m, d] = iso.split("-").map(Number);
    if (freq === "weekly") return offsetIsoDate(iso, 7);
    if (freq === "yearly") {
        const ny = y + 1;
        const maxD = new Date(ny, m, 0).getDate();
        return `${ny}-${String(m).padStart(2, "0")}-${String(Math.min(dueDay || d, maxD)).padStart(2, "0")}`;
    }
    const ny = m === 12 ? y + 1 : y;
    const nm = m === 12 ? 1 : m + 1;
    const maxD = new Date(ny, nm, 0).getDate();
    return `${ny}-${String(nm).padStart(2, "0")}-${String(Math.min(dueDay || d, maxD)).padStart(2, "0")}`;
}

function defaultDemoBills(): DemoBillRecord[] {
    const base = today();
    const soon = offsetIsoDate(base, 2);
    const mid = offsetIsoDate(base, 7);
    const later = offsetIsoDate(base, 12);
    return [
        {
            id: "bill-wifi",
            name: "Internet WiFi Rumah",
            amount: 350000,
            frequency: "monthly",
            due_day: Number(soon.slice(8, 10)),
            next_due_date: soon,
            account_id: "bca",
            category_id: "bills",
            kind: "bill",
            total_installments: null,
            paid_installments: 0,
            auto_post: false,
            remind_days_before: 3,
            active: true,
            note: "Tagihan internet bulanan",
        },
        {
            id: "bill-laptop",
            name: "Cicilan Laptop Kerja",
            amount: 950000,
            frequency: "monthly",
            due_day: Number(mid.slice(8, 10)),
            next_due_date: mid,
            account_id: "bca",
            category_id: "shopping",
            kind: "installment",
            total_installments: 12,
            paid_installments: 4,
            auto_post: false,
            remind_days_before: 3,
            active: true,
            note: "Tenor tetap 12 bulan (0%)",
        },
        {
            id: "bill-cloud",
            name: "Langganan Cloud Storage",
            amount: 49000,
            frequency: "monthly",
            due_day: Number(later.slice(8, 10)),
            next_due_date: later,
            account_id: "gopay",
            category_id: "bills",
            kind: "bill",
            total_installments: null,
            paid_installments: 0,
            auto_post: true,
            remind_days_before: 1,
            active: true,
            note: "Auto-debit bulanan",
        },
    ];
}

function initialStore(): DemoStore {
    const anchor = today().slice(0, 7);
    const prev = shiftMonth(anchor, -1);
    const accounts: Account[] = [
        {
            id: "bca",
            code: "BCA",
            name: "myBCA",
            kind: "bank",
            account_number: "1234567890",
            opening_date: "2026-01-01",
            opening_balance: 5000000,
            balance: 6840000,
        },
        {
            id: "gopay",
            code: "GOPAY",
            name: "GoPay",
            kind: "ewallet",
            account_number: "081234567890",
            opening_date: "2026-01-01",
            opening_balance: 500000,
            balance: 485000,
        },
        {
            id: "cash",
            code: "CASH",
            name: "Tunai",
            kind: "cash",
            opening_date: "2026-01-01",
            opening_balance: 2500000,
            balance: 460000,
        },
        {
            id: "rdpu",
            code: "RDPU",
            name: "Reksadana Pasar Uang",
            kind: "investment",
            opening_date: "2026-01-01",
            opening_balance: 5000000,
            balance: 5000000,
        },
    ];

    const categories: Category[] = [
        { id: "food", code: "FOOD", name: "Makan & minum", kind: "expense" },
        { id: "shopping", code: "SHOPPING", name: "Belanja", kind: "expense" },
        { id: "transport", code: "TRANSPORT", name: "Transportasi", kind: "expense" },
        { id: "bills", code: "BILLS", name: "Tagihan", kind: "expense" },
        { id: "other", code: "OTHER", name: "Lainnya", kind: "expense" },
        { id: "salary", code: "GAJI", name: "Gaji", kind: "income" },
        { id: "bonus", code: "BONUS", name: "Bonus & freelance", kind: "income" },
    ];

    const budgetSpecs = [
        { id: "b-food", category_id: "food", amount: 2400000 },
        { id: "b-shopping", category_id: "shopping", amount: 1500000 },
        { id: "b-transport", category_id: "transport", amount: 1000000 },
        { id: "b-bills", category_id: "bills", amount: 1800000 },
        { id: "b-other", category_id: "other", amount: 600000 },
    ];

    const settings: Settings = {
        monthly_start_day: 1,
        weekly_start_day: 1,
        default_account_id: "bca",
    };

    const goals: Goal[] = [
        { id: "goal-darurat", name: "Dana Darurat", target: 10_000_000, reserved: 2_500_000, target_date: "2027-06-30" },
        { id: "goal-liburan", name: "Liburan Keluarga", target: 4_000_000, reserved: 1_200_000, target_date: "2027-12-15" },
    ];
    const goalAllocations = [
        { goal_id: "goal-darurat", account_id: "bca", amount: 2_500_000 },
        { goal_id: "goal-liburan", account_id: "bca", amount: 1_200_000 },
    ];
    const schemes: Scheme[] = [
        {
            id: "scheme-gaji",
            code: "GAJI-DEFAULT",
            name: "Alokasi Gaji Bulanan",
            cycle_day: 1,
            rules: [
                { name: "Dana Darurat", mode: "percent", value: 20, category_ids: [], goal_id: "goal-darurat", rollover: true },
                { name: "Kebutuhan Harian", mode: "percent", value: 50, category_ids: ["food", "bills"], goal_id: null, rollover: false },
                { name: "Sisa Fleksibel", mode: "remainder", value: 0, category_ids: [], goal_id: null, rollover: false },
            ],
            pots: [],
        },
    ];

    const seedRows: [string, string, number, string, Transaction["kind"], number, string?][] = [
        ["Gaji bulanan", "salary", 8500000, "bca", "income", 0.03],
        ["Project desain UI", "bonus", 1500000, "bca", "income", 0.38],
        ["Top up GoPay dari BCA", "", 500000, "bca", "transfer", 0.06, "gopay"],
        ["Belanja bulanan Superindo", "shopping", 810000, "bca", "expense", 0.08],
        ["Listrik PLN dan air", "bills", 680000, "bca", "expense", 0.14],
        ["Pasar Minggu", "food", 470000, "cash", "expense", 0.21],
        ["Toko buku Gramedia", "shopping", 260000, "gopay", "expense", 0.27],
        ["Isi bensin Pertamax", "transport", 430000, "bca", "expense", 0.36],
        ["Warung Bu Siti", "food", 392000, "bca", "expense", 0.48],
        ["Kebutuhan rumah tangga", "other", 380000, "bca", "expense", 0.56],
        ["Belanja dapur segar", "food", 615000, "cash", "expense", 0.67],
        ["Restoran Sederhana", "food", 328000, "bca", "expense", 0.76],
        ["Transportasi daring GoRide", "transport", 302000, "gopay", "expense", 0.85],
        ["GrabBike ke stasiun", "transport", 38000, "gopay", "expense", 0.92],
        ["Kopi Tuku", "food", 35000, "gopay", "expense", 0.97],
    ];

    const transactions: Transaction[] = [];
    for (const [m, factor] of [
        [prev, 0.88],
        [anchor, 1],
    ] as const) {
        const { start, end } = period(m, 1);
        const startMs = new Date(start + "T12:00:00").getTime();
        const endMs = new Date(end + "T12:00:00").getTime();
        const spanDays = Math.max(1, Math.round((endMs - startMs) / 86400000));
        seedRows.forEach(([description, category_id, amount, account_id, k, ratio, to_account_id], i) => {
            const dayOffset = Math.min(spanDays, Math.max(0, Math.round(ratio * spanDays)));
            const d = new Date(startMs + dayOffset * 86400000);
            const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
            transactions.push({
                id: `demo-${m}-${i}`,
                date: iso,
                kind: k,
                amount: Math.round((amount * factor) / 1000) * 1000,
                fee: k === "transfer" ? 1000 : 0,
                description,
                account_id,
                to_account_id: to_account_id || null,
                category_id: category_id || null,
                source: "demo",
            });
        });
    }

    return {
        accounts,
        categories,
        transactions,
        budgetSpecs,
        goals,
        goalAllocations,
        schemes,
        recurringBills: defaultDemoBills(),
        merchants: defaultDemoMerchants(),
        valuations: [
            {
                id: "val-rdpu-1",
                account_id: "rdpu",
                valued_at: today(),
                market_value: 5320000,
                note: "Cek nilai pasar portofolio",
                created_at: "2026-01-01T00:00:00.000Z",
            },
        ],
        settings,
    };
}

function loadStore(): DemoStore {
    if (typeof window === "undefined") return initialStore();
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
            const parsed = JSON.parse(raw) as DemoStore;
            if (parsed && Array.isArray(parsed.accounts) && Array.isArray(parsed.transactions)) {
                return parsed;
            }
        }
    } catch {}
    const fresh = initialStore();
    saveStore(fresh);
    return fresh;
}

function saveStore(store: DemoStore) {
    if (typeof window === "undefined") return;
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch {}
}

export function resetDemoStore() {
    const fresh = initialStore();
    saveStore(fresh);
    return fresh;
}

function effectiveGoalAllocations(store: DemoStore): { goal_id: string; account_id: string; amount: number }[] {
    if (Array.isArray(store.goalAllocations)) {
        return store.goalAllocations.filter(a => a.amount > 0);
    }
    const fallbackAcc = store.settings.default_account_id || store.accounts[0]?.id || "bca";
    return (store.goals || [])
        .filter(g => (g.reserved || 0) > 0)
        .map(g => ({ goal_id: g.id, account_id: fallbackAcc, amount: g.reserved }));
}

function computeDemoGoals(store: DemoStore): Goal[] {
    const allocs = effectiveGoalAllocations(store);
    const todayMs = new Date(today() + "T12:00:00").getTime();
    return (store.goals || []).map(g => {
        const gAllocs = allocs
            .filter(a => a.goal_id === g.id && a.amount > 0)
            .map(a => ({
                account_id: a.account_id,
                account_name: store.accounts.find(acc => acc.id === a.account_id)?.name || "Dompet",
                amount: a.amount,
            }));
        const reserved = gAllocs.reduce((sum, a) => sum + a.amount, 0);
        const remaining_target = Math.max(0, g.target - reserved);
        const percent = g.target > 0 ? Math.min(100, Math.round((100 * reserved) / g.target)) : 0;
        let monthly_suggestion: number | null = null;
        if (g.target_date && remaining_target > 0) {
            const targetMs = new Date(g.target_date + "T12:00:00").getTime();
            const daysLeft = Math.round((targetMs - todayMs) / 86400000);
            const monthsLeft = daysLeft > 0 ? Math.max(1, Math.ceil(daysLeft / 30)) : 1;
            monthly_suggestion = Math.ceil(remaining_target / monthsLeft);
        }
        return {
            ...g,
            reserved,
            remaining_target,
            percent,
            monthly_suggestion,
            allocations: gAllocs,
        };
    });
}

function computeAccounts(store: DemoStore, asOf?: string): Account[] {
    const cutoff = asOf || today();
    const allocs = effectiveGoalAllocations(store);
    const reservedByAcc = new Map<string, number>();
    for (const a of allocs) {
        reservedByAcc.set(a.account_id, (reservedByAcc.get(a.account_id) || 0) + a.amount);
    }
    const vals = (store.valuations || []).filter(v => v.valued_at <= cutoff);
    return store.accounts.map(a => {
        const txCount = store.transactions.filter(
            t => t.account_id === a.id || t.to_account_id === a.id
        ).length;
        const reserved = reservedByAcc.get(a.id) || 0;
        const assetFlag = isAssetAccount(a);
        let bal: number | null;
        if (a.opening_balance == null || !a.opening_date || cutoff < a.opening_date) {
            bal = a.opening_balance == null ? (a.balance ?? null) : null;
        } else {
            bal = a.opening_balance;
            for (const t of store.transactions) {
                if (t.date < a.opening_date) continue;
                if (t.date > cutoff) continue;
                if (t.kind === "transfer") {
                    if (t.account_id === a.id) bal -= t.amount + (t.fee || 0);
                    if (t.to_account_id === a.id) bal += t.amount;
                } else if (t.account_id === a.id) {
                    if (t.kind === "income" || t.kind === "refund") bal += t.amount;
                    else bal -= t.amount;
                }
            }
        }
        let market_value: number | null = null;
        let valuation_date: string | null = null;
        if (assetFlag) {
            const accVals = vals
                .filter(v => v.account_id === a.id)
                .sort(
                    (x, y) =>
                        y.valued_at.localeCompare(x.valued_at) ||
                        (y.created_at || "").localeCompare(x.created_at || "") ||
                        y.id.localeCompare(x.id)
                );
            if (accVals.length) {
                const latest = accVals[0];
                valuation_date = latest.valued_at;
                let postFlows = 0;
                for (const t of store.transactions) {
                    if (t.date <= latest.valued_at || t.date > cutoff) continue;
                    if (t.kind === "transfer") {
                        if (t.account_id === a.id) postFlows -= t.amount + (t.fee || 0);
                        if (t.to_account_id === a.id) postFlows += t.amount;
                    } else if (t.account_id === a.id) {
                        if (t.kind === "income" || t.kind === "refund") postFlows += t.amount;
                        else postFlows -= t.amount;
                    }
                }
                market_value = Math.max(0, latest.market_value + postFlows);
            } else {
                market_value = bal;
            }
        }
        const unrealized_gain = assetFlag && market_value != null && bal != null ? market_value - bal : null;
        return {
            ...a,
            balance: bal,
            reserved,
            free_balance: bal == null ? null : bal - reserved,
            tx_count: txCount,
            is_asset: assetFlag,
            cost_basis: assetFlag ? bal : null,
            market_value,
            unrealized_gain,
            valuation_date,
        };
    });
}

function computeDemoMerchants(store: DemoStore): MerchantRule[] {
    const raw = Array.isArray(store.merchants) ? store.merchants : defaultDemoMerchants();
    return raw
        .map(m => {
            const cat = m.default_category_id ? store.categories.find(c => c.id === m.default_category_id) : null;
            return {
                ...m,
                category_name: cat?.name || null,
                category_kind: cat?.kind || null,
                aliases: Array.isArray(m.aliases) ? m.aliases : [m.name.toLowerCase()],
            };
        })
        .sort((a, b) => a.name.localeCompare(b.name, "id"));
}

function escapeDemoRegex(text: string): string {
    return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildDemoCategoryHints(categories: Category[], merchants: MerchantRule[] = []): CategoryHint[] {
    const hints: CategoryHint[] = [];
    for (const m of merchants) {
        const cat = m.default_category_id
            ? categories.find(c => c.id === m.default_category_id && !c.archived)
            : null;
        if (!cat) continue;
        const terms = Array.from(
            new Set([m.name, ...(m.aliases || [])].map(t => t.trim().toLowerCase()).filter(t => t.length >= 3))
        ).sort((a, b) => b.length - a.length);
        if (!terms.length) continue;
        hints.push({
            kind: cat.kind,
            category_id: cat.id,
            category_name: cat.name,
            pattern: `(?<!\\w)(?:${terms.map(escapeDemoRegex).join("|")})(?!\\w)`,
            source: "learned",
        });
    }

    const rules: ["expense" | "income", RegExp, string][] = [
        [
            "expense",
            /makan|minum|kuliner|konsumsi|food|kopi|resto|jajan/i,
            "\\b(kopi|coffee|cafe|resto|warung|bakso|mie|ayam|nasi|sate|soto|padang|mixue|tuku|kenangan|starbucks|kfc|mcd|hokben|gofood|grabfood|makan|minum)\\b",
        ],
        [
            "expense",
            /belanja|kebutuhan|grocer|mart|rumah|pasar|shop/i,
            "\\b(indomaret|alfamart|superindo|hypermart|transmart|minimarket|pasar|tokopedia|shopee|lazada|ikea|sabun|beras|minyak|belanja)\\b",
        ],
        [
            "expense",
            /transport|jalan|kendaraan|bensin|bbm|parkir|tol/i,
            "\\b(pertamina|shell|spbu|pertalite|pertamax|bensin|parkir|tol|gojek|goride|gocar|grab|grabbike|grabcar|bluebird|taksi|kereta|mrt|krl|transjakarta)\\b",
        ],
        [
            "expense",
            /tagih|utilit|listrik|air|internet|pulsa|bill|langganan/i,
            "\\b(pln|listrik|token|pdam|air|indihome|biznet|wifi|internet|telkomsel|indosat|xl|pulsa|bpjs|netflix|spotify|youtube|icloud|tagihan)\\b",
        ],
        ["income", /gaji|salary|upah|payroll/i, "\\b(gaji|salary|payroll|upah)\\b"],
        ["income", /bonus|thr|freelance|proyek|komisi/i, "\\b(bonus|thr|freelance|project|proyek|komisi|insentif)\\b"],
    ];
    for (const [kind, catRx, pattern] of rules) {
        const match = categories.find(c => c.kind === kind && !c.archived && catRx.test(c.name));
        if (match) {
            hints.push({ kind, category_id: match.id, category_name: match.name, pattern, source: "default" });
        }
    }
    return hints;
}

function computeDemoBills(store: DemoStore, periodEnd: string): RecurringBill[] {
    const raw = Array.isArray(store.recurringBills) ? store.recurringBills : defaultDemoBills();
    const todayIso = today();
    const todayMs = new Date(todayIso + "T12:00:00").getTime();
    return raw
        .map(b => {
            const dueMs = new Date(b.next_due_date + "T12:00:00").getTime();
            const days_until_due = Math.round((dueMs - todayMs) / 86400000);
            const isCompleted =
                b.kind === "installment" && b.total_installments != null && b.paid_installments >= b.total_installments;
            const status: RecurringBill["status"] = !b.active
                ? isCompleted
                    ? "completed"
                    : "paused"
                : days_until_due < 0
                  ? "overdue"
                  : days_until_due <= b.remind_days_before
                    ? "due_soon"
                    : "upcoming";
            const remInst =
                b.kind === "installment" && b.total_installments != null
                    ? Math.max(0, b.total_installments - b.paid_installments)
                    : null;
            let cycle_occurrences = 0;
            if (b.active && (remInst == null || remInst > 0) && b.next_due_date <= periodEnd) {
                if (b.frequency === "weekly") {
                    let cur = b.next_due_date;
                    while (cur <= periodEnd && cycle_occurrences < 5) {
                        cycle_occurrences += 1;
                        cur = offsetIsoDate(cur, 7);
                    }
                } else {
                    cycle_occurrences = 1;
                }
                if (remInst != null) cycle_occurrences = Math.min(cycle_occurrences, remInst);
            }
            const acc = b.account_id ? store.accounts.find(a => a.id === b.account_id) : null;
            const cat = b.category_id ? store.categories.find(c => c.id === b.category_id) : null;
            return {
                ...b,
                account_name: acc?.name || null,
                category_name: cat?.name || null,
                remaining_installments: remInst,
                days_until_due,
                status,
                due_in_cycle: cycle_occurrences > 0,
                cycle_occurrences,
                cycle_amount: cycle_occurrences * b.amount,
                last_paid_date: b.last_paid_date || null,
                last_reminded_at: null,
            };
        })
        .sort((a, b) => Number(b.active) - Number(a.active) || a.next_due_date.localeCompare(b.next_due_date));
}

function computeDemoWealthOverview(accounts: Account[], unpaidBillsCycle = 0): WealthOverview {
    let liquid_balance = 0;
    let reserved_balance = 0;
    let asset_balance = 0;
    let asset_cost_basis = 0;
    let unconfigured_accounts = 0;
    for (const acc of accounts) {
        if (isAssetAccount(acc)) {
            const effective = acc.market_value ?? acc.balance;
            if (effective == null) {
                unconfigured_accounts += 1;
                continue;
            }
            asset_balance += effective;
            asset_cost_basis += acc.balance ?? effective;
        } else {
            if (acc.balance == null) {
                unconfigured_accounts += 1;
                continue;
            }
            liquid_balance += acc.balance;
            reserved_balance += Math.max(0, acc.reserved || 0);
        }
    }
    const unpaid = Math.max(0, unpaidBillsCycle);
    return {
        liquid_balance,
        reserved_balance,
        unpaid_bills_cycle: unpaid,
        free_liquid_balance: Math.max(0, liquid_balance - reserved_balance - unpaid),
        asset_balance,
        asset_cost_basis,
        unrealized_gain: asset_balance - asset_cost_basis,
        net_worth: liquid_balance + asset_balance,
        unconfigured_accounts,
    };
}

function computeDemoTrends(store: DemoStore, cycles = 6, anchorMonth?: string | null): TrendsData {
    const startDay = store.settings.monthly_start_day || 1;
    const todayIso = today();
    const endMonth = anchorMonth || cycleMonthForDate(todayIso, startDay);
    const span = Math.max(3, Math.min(12, cycles));
    const months = Array.from({ length: span }, (_, i) => shiftMonth(endMonth, -(span - 1 - i)));
    const catTotals = new Map<string, number[]>();
    const series = months.map((m, idx) => {
        const range = period(m, startDay);
        const s = computeSummary(store, range.start, range.end);
        for (const c of s.categories || []) {
            const arr = catTotals.get(c.name) || Array(span).fill(0);
            arr[idx] = c.amount;
            catTotals.set(c.name, arr);
        }
        const net = s.income - s.expense;
        return {
            month: m,
            start: range.start,
            end: range.end,
            income: s.income,
            expense: s.expense,
            net,
            saving_rate: s.income > 0 ? Math.round((100 * net) / s.income) : 0,
        };
    });
    const category_trends = Array.from(catTotals.entries())
        .map(([name, arr]) => ({ name, total: arr.reduce((a, b) => a + b, 0), series: arr }))
        .filter(x => x.total > 0)
        .sort((a, b) => b.total - a.total)
        .slice(0, 5);
    const net_worth_series = series.map(pt => {
        const cutoff = pt.end < todayIso ? pt.end : todayIso;
        const accs = computeAccounts(store, cutoff);
        const w = computeDemoWealthOverview(accs);
        return {
            month: pt.month,
            as_of: cutoff,
            liquid_balance: w.liquid_balance,
            asset_balance: w.asset_balance,
            net_worth: w.net_worth,
        };
    });
    const last = series[series.length - 1];
    const lastNw = net_worth_series[net_worth_series.length - 1];
    const startMs = new Date(last.start + "T12:00:00").getTime();
    const endMs = new Date(last.end + "T12:00:00").getTime();
    const todayMs = new Date(todayIso + "T12:00:00").getTime();
    const daysTotal = Math.max(1, Math.round((endMs - startMs) / 86400000) + 1);
    const daysElapsed =
        todayIso < last.start ? 0 : todayIso > last.end ? daysTotal : Math.max(1, Math.round((todayMs - startMs) / 86400000) + 1);
    const daysRemaining = todayIso < last.start ? daysTotal : todayIso > last.end ? 0 : Math.max(0, daysTotal - daysElapsed);
    const bills = computeDemoBills(store, last.end);
    const unpaid = bills.filter(b => b.active).reduce((s, b) => s + b.cycle_amount, 0);
    const avgDaily = daysElapsed > 0 ? Math.floor(last.expense / daysElapsed) : 0;
    const remExp = daysRemaining > 0 ? avgDaily * daysRemaining + unpaid : unpaid;
    const populated = series.filter(c => c.income > 0 || c.expense > 0);
    const withInc = series.filter(c => c.income > 0);
    return {
        cycles: span,
        anchor_month: endMonth,
        monthly_start_day: startDay,
        series,
        category_trends,
        net_worth_series,
        averages: {
            income: populated.length ? Math.round(populated.reduce((a, b) => a + b.income, 0) / populated.length) : 0,
            expense: populated.length ? Math.round(populated.reduce((a, b) => a + b.expense, 0) / populated.length) : 0,
            saving_rate: withInc.length ? Math.round(withInc.reduce((a, b) => a + b.saving_rate, 0) / withInc.length) : 0,
        },
        projection: {
            month: last.month,
            days_total: daysTotal,
            days_elapsed: daysElapsed,
            days_remaining: daysRemaining,
            current_income: last.income,
            current_expense: last.expense,
            unpaid_bills_cycle: unpaid,
            avg_daily_expense: avgDaily,
            projected_expense: last.expense + remExp,
            projected_net: last.income - (last.expense + remExp),
            current_liquid_balance: lastNw?.liquid_balance ?? 0,
            projected_end_liquid: (lastNw?.liquid_balance ?? 0) - remExp,
        },
    };
}

function computeDemoUnbudgeted(
    store: DemoStore,
    budgets: Budget[],
    start: string,
    end: string
): UnbudgetedCategory[] {
    const budgetedIds = new Set(budgets.map(b => b.category_id));
    const inRange = store.transactions.filter(t => t.date >= start && t.date <= end);
    const spentByCat = new Map<string, number>();
    for (const t of inRange) {
        if (t.splits?.length) {
            for (const sp of t.splits) {
                if (sp.role !== "income" && sp.category_id) {
                    spentByCat.set(sp.category_id, (spentByCat.get(sp.category_id) || 0) + sp.amount);
                }
            }
        } else if (t.category_id && (t.kind === "expense" || t.kind === "refund")) {
            spentByCat.set(t.category_id, (spentByCat.get(t.category_id) || 0) + expense(t));
        }
    }
    return store.categories
        .filter(c => c.kind === "expense" && !c.archived && !budgetedIds.has(c.id) && !(c.parent_id && budgetedIds.has(c.parent_id)))
        .map(c => {
            const childIds = store.categories.filter(ch => ch.parent_id === c.id && !budgetedIds.has(ch.id)).map(ch => ch.id);
            const spent = Math.max(0, [c.id, ...childIds].reduce((s, id) => s + (spentByCat.get(id) || 0), 0));
            return {
                category_id: c.id,
                category_name: c.name,
                parent_id: c.parent_id || null,
                spent,
                suggested_amount: spent > 0 ? Math.ceil(spent / 100000) * 100000 : 500000,
            };
        })
        .sort((a, b) => b.spent - a.spent || a.category_name.localeCompare(b.category_name, "id"));
}

function computeDemoInsights(
    budgetAlerts: Budget[],
    pacing: CyclePacing,
    categoryDeltas: CategoryDelta[],
    wealth: WealthOverview,
    income: number,
    exp: number,
    dueBills: RecurringBill[] = []
): SmartInsight[] {
    const out: SmartInsight[] = [];
    if (dueBills.length) {
        const overdue = dueBills.filter(b => b.status === "overdue");
        const totalDue = dueBills.reduce((s, b) => s + b.amount, 0);
        const detail = dueBills
            .slice(0, 2)
            .map(b => {
                const tag =
                    b.days_until_due < 0
                        ? `terlewat ${Math.abs(b.days_until_due)} hr`
                        : b.days_until_due === 0
                          ? "hari ini"
                          : b.days_until_due === 1
                            ? "besok"
                            : `H-${b.days_until_due}`;
                return `${b.name} (${tag})`;
            })
            .join(" · ");
        out.push({
            id: "due-bills",
            severity: overdue.length ? "action" : "warning",
            title: overdue.length
                ? `${dueBills.length} tagihan jatuh tempo / terlewat (${money(totalDue)})`
                : `${dueBills.length} tagihan segera jatuh tempo (${money(totalDue)})`,
            detail,
            action_page: "budgets",
            action_tab: "bills",
            action_label: "Bayar / Cek",
        });
    }
    if (budgetAlerts.length) {
        const over = budgetAlerts.filter(b => b.status === "over");
        const top = budgetAlerts
            .slice(0, 2)
            .map(b => `${b.category_name} (${b.percent}%)`)
            .join(" · ");
        out.push({
            id: over.length ? "budget-over" : "budget-warning",
            severity: "warning",
            title: over.length
                ? `${over.length} pos anggaran melewati batas siklus`
                : `${budgetAlerts.length} pos anggaran mendekati batas (≥80%)`,
            detail: top,
            action_page: "budgets",
            action_tab: "budgets",
            action_label: "Cek Perencanaan",
        });
    }
    const topDelta = categoryDeltas.find(d => d.previous > 0 && Math.abs(d.delta) >= 50000 && Math.abs(d.percent_change) >= 15);
    if (topDelta) {
        out.push({
            id: `delta-${topDelta.name}`,
            severity: topDelta.delta > 0 ? "warning" : "positive",
            title:
                topDelta.delta > 0
                    ? `Pos ${topDelta.name} naik ${topDelta.percent_change}% (+${money(topDelta.delta)})`
                    : `Pos ${topDelta.name} lebih hemat ${Math.abs(topDelta.percent_change)}% (−${money(Math.abs(topDelta.delta))})`,
            detail: `Siklus lalu ${money(topDelta.previous)} → sekarang ${money(topDelta.current)}.`,
            action_page: "stats",
            action_tab: "cycle",
            action_label: "Lihat Wawasan",
        });
    }
    if (out.length < 3 && pacing.total_budget > 0 && pacing.pacing_status === "on_track") {
        out.push({
            id: "pacing-on-track",
            severity: "positive",
            title: `Laju belanja sesuai jalur (${pacing.budget_spent_percent}% anggaran di ${pacing.elapsed_percent}% siklus)`,
            detail: `Batas aman ${money(pacing.safe_daily_allowance)}/hari untuk ${pacing.days_remaining} hari tersisa.`,
            action_page: "budgets",
            action_tab: "budgets",
            action_label: "Detail",
        });
    } else if (out.length < 3 && income > 0 && exp <= income) {
        const pct = Math.round(((income - exp) * 100) / income);
        out.push({
            id: "saving-rate",
            severity: "positive",
            title: `Rasio tabungan siklus ini ${pct}%`,
            detail: `Arus kas bersih +${money(income - exp)} · Uang bebas siap pakai ${money(wealth.free_liquid_balance)}.`,
            action_page: "stats",
            action_tab: "cycle",
            action_label: "Wawasan",
        });
    }
    return out.slice(0, 3);
}

function decorateTx(t: Transaction, store: DemoStore): Transaction {
    const acc = store.accounts.find(a => a.id === t.account_id);
    const toAcc = t.to_account_id ? store.accounts.find(a => a.id === t.to_account_id) : null;
    const cat = t.category_id ? store.categories.find(c => c.id === t.category_id) : null;
    const decoratedSplits = t.splits?.map(s => ({
        ...s,
        category_name:
            s.role === "fee"
                ? "Biaya admin"
                : store.categories.find(c => c.id === s.category_id)?.name || "Belum dikategorikan",
    }));
    const splitNames = decoratedSplits
        ?.filter(s => s.role !== "fee" && s.category_name)
        .map(s => s.category_name!);
    return {
        ...t,
        account_name: acc?.name || "Dompet",
        to_account_name: toAcc?.name || null,
        category_name: cat?.name || (splitNames?.length ? splitNames.join(" + ") : null),
        splits: decoratedSplits,
    };
}

function computeBudgets(store: DemoStore, start: string, end: string): Budget[] {
    const inRange = store.transactions.filter(t => t.date >= start && t.date <= end);
    return store.budgetSpecs
        .map(b => {
            const cat = store.categories.find(c => c.id === b.category_id);
            if (!cat) return null;
            const childIds = store.categories.filter(c => c.parent_id === cat.id).map(c => c.id);
            const targetIds = new Set([cat.id, ...childIds]);
            const spent = Math.max(
                0,
                inRange
                    .filter(t => {
                        if (t.splits?.length) {
                            return t.splits.some(s => s.category_id && targetIds.has(s.category_id));
                        }
                        return t.category_id ? targetIds.has(t.category_id) : false;
                    })
                    .reduce((sum, t) => {
                        if (t.splits?.length) {
                            return (
                                sum +
                                t.splits
                                    .filter(s => s.category_id && targetIds.has(s.category_id))
                                    .reduce((acc, s) => acc + s.amount, 0)
                            );
                        }
                        return sum + expense(t);
                    }, 0)
            );
            const remaining = b.amount - spent;
            const percent = b.amount > 0 ? Math.round((100 * spent) / b.amount) : 0;
            const status: Budget["status"] =
                spent > b.amount ? "over" : spent >= b.amount * 0.8 ? "warning" : "safe";
            return {
                id: b.id,
                category_id: b.category_id,
                category_name: cat.name,
                amount: b.amount,
                spent,
                remaining,
                percent,
                status,
            };
        })
        .filter((b): b is Budget => b !== null)
        .sort((a, b) => b.percent - a.percent);
}

function computeSummary(store: DemoStore, start: string, end: string): Summary {
    const txs = store.transactions
        .filter(t => t.date >= start && t.date <= end)
        .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
        .map(t => decorateTx(t, store));

    const inc = txs.reduce((s, t) => s + (t.kind === "income" ? t.amount : 0), 0);
    const ex = txs.reduce((s, t) => s + expense(t), 0);

    const catMap = new Map<string, number>();
    const incCatMap = new Map<string, number>();
    for (const t of txs) {
        if (t.kind === "income") {
            const name = t.category_name || "Pemasukan lainnya";
            incCatMap.set(name, (incCatMap.get(name) || 0) + t.amount);
        } else if (t.kind === "expense" || t.kind === "refund") {
            if (t.splits?.length) {
                for (const sp of t.splits) {
                    const cName =
                        store.categories.find(c => c.id === sp.category_id)?.name || "Belum dikategorikan";
                    catMap.set(cName, (catMap.get(cName) || 0) + sp.amount);
                }
            } else {
                const name = t.category_name || "Belum dikategorikan";
                catMap.set(name, (catMap.get(name) || 0) + expense(t));
            }
        } else if (t.kind === "transfer" && t.fee) {
            catMap.set("Biaya admin", (catMap.get("Biaya admin") || 0) + t.fee);
        }
    }

    const categories = Array.from(catMap.entries())
        .filter(([, amount]) => amount > 0)
        .map(([name, amount]) => ({ name, amount }))
        .sort((a, b) => b.amount - a.amount);

    const income_categories = Array.from(incCatMap.entries())
        .filter(([, amount]) => amount > 0)
        .map(([name, amount]) => ({ name, amount }))
        .sort((a, b) => b.amount - a.amount);

    const startMs = new Date(start + "T12:00:00").getTime();
    const endMs = new Date(end + "T12:00:00").getTime();
    const spanMs = Math.max(86400000, endMs - startMs + 86400000);
    const prevEndDate = new Date(startMs - 86400000);
    const prevStartDate = new Date(startMs - spanMs);
    const fmt = (d: Date) =>
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const prevStart = fmt(prevStartDate);
    const prevEnd = fmt(prevEndDate);
    const prevTxs = store.transactions.filter(t => t.date >= prevStart && t.date <= prevEnd);
    const prevIncome = prevTxs.reduce((s, t) => s + (t.kind === "income" ? t.amount : 0), 0);
    const prevExpense = prevTxs.reduce((s, t) => s + expense(t), 0);

    const accounts = computeAccounts(store, end);
    const budgets = computeBudgets(store, start, end);
    const budget_alerts = budgets.filter(b => b.status === "warning" || b.status === "over");

    const prevCatMap = new Map<string, number>();
    for (const t of prevTxs) {
        if (t.kind === "expense" || t.kind === "refund") {
            if (t.splits?.length) {
                for (const sp of t.splits) {
                    const cName =
                        store.categories.find(c => c.id === sp.category_id)?.name || "Belum dikategorikan";
                    prevCatMap.set(cName, (prevCatMap.get(cName) || 0) + sp.amount);
                }
            } else {
                const cName =
                    store.categories.find(c => c.id === t.category_id)?.name || "Belum dikategorikan";
                prevCatMap.set(cName, (prevCatMap.get(cName) || 0) + expense(t));
            }
        } else if (t.kind === "transfer" && t.fee) {
            prevCatMap.set("Biaya admin", (prevCatMap.get("Biaya admin") || 0) + t.fee);
        }
    }
    const category_deltas: CategoryDelta[] = Array.from(new Set([...catMap.keys(), ...prevCatMap.keys()]))
        .map(name => {
            const current = catMap.get(name) || 0;
            const previous = prevCatMap.get(name) || 0;
            const delta = current - previous;
            const percent_change = previous > 0 ? Math.round((100 * delta) / previous) : current > 0 ? 100 : 0;
            return { name, current, previous, delta, percent_change };
        })
        .filter(d => d.current !== 0 || d.previous !== 0)
        .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || b.current - a.current)
        .slice(0, 8);

    const todayIso = today();
    const daysTotal = Math.max(1, Math.round((endMs - startMs) / 86400000) + 1);
    const todayMs = new Date(todayIso + "T12:00:00").getTime();
    const daysElapsed =
        todayIso < start ? 0 : todayIso > end ? daysTotal : Math.max(1, Math.round((todayMs - startMs) / 86400000) + 1);
    const daysRemaining = todayIso < start ? daysTotal : todayIso > end ? 0 : Math.max(0, daysTotal - daysElapsed + 1);
    const elapsedPercent = Math.round((100 * daysElapsed) / daysTotal);
    const totalBudget = budgets.reduce((acc, b) => acc + b.amount, 0);
    const totalBudgetSpent = budgets.reduce((acc, b) => acc + b.spent, 0);
    const budgetRemaining = totalBudget - totalBudgetSpent;
    const budgetSpentPercent = totalBudget > 0 ? Math.round((100 * totalBudgetSpent) / totalBudget) : 0;
    const bills = computeDemoBills(store, end);
    const unpaidBillsCycle = bills.filter(b => b.active).reduce((s, b) => s + b.cycle_amount, 0);
    const dueBills = bills.filter(b => b.active && (b.status === "overdue" || b.status === "due_soon"));
    const safeDaily =
        daysRemaining <= 0
            ? 0
            : totalBudget > 0
              ? Math.floor(Math.max(0, budgetRemaining - unpaidBillsCycle) / daysRemaining)
              : inc > 0
                ? Math.floor(Math.max(0, inc - ex - unpaidBillsCycle) / daysRemaining)
                : 0;
    const pacing: CyclePacing = {
        as_of: todayIso,
        days_total: daysTotal,
        days_elapsed: daysElapsed,
        days_remaining: daysRemaining,
        elapsed_percent: elapsedPercent,
        total_budget: totalBudget,
        total_budget_spent: totalBudgetSpent,
        budget_remaining: budgetRemaining,
        budget_spent_percent: budgetSpentPercent,
        unpaid_bills_cycle: unpaidBillsCycle,
        safe_daily_allowance: safeDaily,
        allowance_basis: totalBudget > 0 ? "budget" : inc > 0 ? "income" : "none",
        pacing_status:
            totalBudget === 0
                ? "no_budget"
                : totalBudgetSpent > totalBudget
                  ? "over"
                  : budgetSpentPercent >= 80 || budgetSpentPercent >= elapsedPercent + 10
                    ? "ahead"
                    : "on_track",
    };

    const wealth_overview = computeDemoWealthOverview(accounts, unpaidBillsCycle);
    const unbudgeted_categories = computeDemoUnbudgeted(store, budgets, start, end);
    const smart_insights = computeDemoInsights(budget_alerts, pacing, category_deltas, wealth_overview, inc, ex, dueBills);

    return {
        start,
        end,
        income: inc,
        expense: ex,
        net: inc - ex,
        categories,
        income_categories,
        budgets,
        budget_alerts,
        unbudgeted_categories,
        pacing,
        wealth_overview,
        smart_insights,
        category_deltas,
        previous: {
            start: prevStart,
            end: prevEnd,
            income: prevIncome,
            expense: prevExpense,
            net: prevIncome - prevExpense,
        },
        accounts,
        reviews: 0,
        transactions: txs,
    };
}

export function handleDemoRequest(path: string, init: RequestInit = {}): unknown {
    const store = loadStore();
    const method = (init.method || "GET").toUpperCase();
    const url = new URL(path, "http://localhost");
    const pathname = url.pathname;
    const body =
        init.body && typeof init.body === "string"
            ? JSON.parse(init.body)
            : init.body instanceof FormData
              ? init.body
              : {};

    // Single-request bootstrap (matches deduplicated GET /v1/bootstrap)
    if (pathname === "/bootstrap" && method === "GET") {
        const startDay = store.settings.monthly_start_day || 1;
        const reqMonth = url.searchParams.get("month");
        const activeMonth = reqMonth || cycleMonthForDate(today(), startDay);
        const range = period(activeMonth, startDay);
        const start = url.searchParams.get("start") || range.start;
        const end = url.searchParams.get("end") || range.end;
        const full = computeSummary(store, start, end);
        const accounts = computeAccounts(store);
        const bills = computeDemoBills(store, end);
        const unpaidBillsCycle = bills.filter(b => b.active).reduce((s, b) => s + b.cycle_amount, 0);
        const dueBills = bills.filter(b => b.active && (b.status === "overdue" || b.status === "due_soon"));
        const wealth_overview = computeDemoWealthOverview(accounts, unpaidBillsCycle);
        const {
            transactions: _t,
            budgets: _b,
            accounts: _a,
            wealth_overview: _w,
            unbudgeted_categories: _u,
            smart_insights: _i,
            ...compactSummary
        } = full;
        return {
            month: activeMonth,
            settings: store.settings,
            accounts,
            categories: store.categories,
            transactions: full.transactions || [],
            reviews: [],
            budgets: full.budgets || computeBudgets(store, start, end),
            unbudgeted_categories: full.unbudgeted_categories || [],
            goals: computeDemoGoals(store),
            recurring_bills: bills,
            merchants: computeDemoMerchants(store),
            wealth_overview,
            smart_insights: computeDemoInsights(
                full.budget_alerts || [],
                full.pacing!,
                full.category_deltas || [],
                wealth_overview,
                full.income,
                full.expense,
                dueBills
            ),
            category_hints: buildDemoCategoryHints(store.categories, computeDemoMerchants(store)),
            summary: compactSummary,
            connections: [
                { source: "bca", last_received_at: null },
                { source: "gopay", last_received_at: null },
                { source: "telegram", last_received_at: null },
            ],
        };
    }

    // Auth simulation routes
    if (pathname === "/auth/session") {
        return { authenticated: false, mode: "demo", needs_setup: false, user: null };
    }
    if (pathname === "/auth/me") {
        return { user: null };
    }

    // Settings
    if (pathname === "/settings") {
        if (method === "GET") return store.settings;
        if (method === "PUT") {
            store.settings = { ...store.settings, ...body };
            saveStore(store);
            return store.settings;
        }
    }

    // Accounts
    if (pathname === "/accounts") {
        if (method === "GET") return computeAccounts(store);
        if (method === "POST") {
            const id = "acc-" + Date.now();
            const acc: Account = {
                id,
                code: body.code || id.toUpperCase(),
                name: body.name,
                kind: body.kind || "wallet",
                account_number: body.account_number || null,
                opening_date: body.opening_date ?? null,
                opening_balance: body.opening_balance ?? null,
            };
            store.accounts.push(acc);
            saveStore(store);
            return computeAccounts(store).find(a => a.id === id);
        }
    }
    if (pathname.startsWith("/accounts/")) {
        const rest = pathname.slice("/accounts/".length);
        // Handle /accounts/:id/valuations BEFORE generic /accounts/:id lookup (prevents route shadowing).
        if (rest.includes("/valuations")) {
            const parts = pathname.split("/").filter(Boolean); // ["accounts", id, "valuations", valId?]
            const accId = decodeURIComponent(parts[1] || "");
            const accExists = store.accounts.some(a => a.id === accId);
            if (!accExists) throw new Error("Dompet tidak ditemukan.");
            const list = Array.isArray(store.valuations) ? [...store.valuations] : [];
            if (parts.length === 3 && method === "GET") {
                return list
                    .filter(v => v.account_id === accId)
                    .sort(
                        (a, b) =>
                            b.valued_at.localeCompare(a.valued_at) ||
                            (b.created_at || "").localeCompare(a.created_at || "") ||
                            b.id.localeCompare(a.id)
                    );
            }
            if (parts.length === 3 && method === "POST") {
                const val: AssetValuation = {
                    id: "val-" + Date.now(),
                    account_id: accId,
                    valued_at: body.valued_at || today(),
                    market_value: Number(body.market_value ?? 0),
                    note: String(body.note || ""),
                    created_at: new Date().toISOString(),
                };
                list.unshift(val);
                store.valuations = list;
                saveStore(store);
                return { valuation: val, account: computeAccounts(store).find(a => a.id === accId) };
            }
            if (parts.length === 4 && method === "DELETE") {
                const valId = decodeURIComponent(parts[3]);
                store.valuations = list.filter(v => v.id !== valId);
                saveStore(store);
                return null;
            }
        }
        if (rest.endsWith("/reconcile") && method === "POST") {
            const id = decodeURIComponent(rest.slice(0, -"/reconcile".length));
            const idx = store.accounts.findIndex(a => a.id === id);
            if (idx === -1) throw new Error("Dompet tidak ditemukan.");
            const acc = store.accounts[idx];
            const actual = Number(body.actual_balance);
            const mode = body.mode === "opening_balance" ? "opening_balance" : "transaction";
            const txDate = body.date || today();
            const computed = computeAccounts(store).find(a => a.id === id)!;
            if (acc.opening_date == null) {
                if (mode !== "opening_balance") {
                    throw new Error("Dompet belum memiliki saldo awal. Pilih mode Koreksi Saldo Awal.");
                }
                acc.opening_date = txDate;
                acc.opening_balance = actual;
                saveStore(store);
                return { changed: true, mode, delta: actual, previous_balance: null, balance: actual, transaction_id: null };
            }
            const cur = computed.balance ?? 0;
            const delta = actual - cur;
            if (delta === 0) {
                return { changed: false, mode, delta: 0, previous_balance: cur, balance: cur, transaction_id: null };
            }
            if (mode === "opening_balance") {
                acc.opening_balance = (acc.opening_balance || 0) + delta;
                saveStore(store);
                return { changed: true, mode, delta, previous_balance: cur, balance: actual, transaction_id: null };
            }
            const txId = "tx-rec-" + Date.now();
            store.transactions.unshift({
                id: txId,
                date: txDate,
                kind: delta > 0 ? "income" : "expense",
                account_id: id,
                to_account_id: null,
                amount: Math.abs(delta),
                fee: 0,
                description: (body.description || "Penyesuaian saldo (Opname)").trim(),
                category_id: body.category_id || null,
                source: "reconcile",
            });
            saveStore(store);
            return { changed: true, mode, delta, previous_balance: cur, balance: actual, transaction_id: txId };
        }
        const id = decodeURIComponent(rest);
        const idx = store.accounts.findIndex(a => a.id === id);
        if (idx === -1) throw new Error("Dompet tidak ditemukan.");
        if (method === "PATCH") {
            const current = store.accounts[idx];
            store.accounts[idx] = {
                ...current,
                name: body.name ?? current.name,
                code: body.code ?? current.code,
                kind: body.kind ?? current.kind,
                account_number: "account_number" in body ? body.account_number : current.account_number,
                opening_date: body.clear_opening ? null : body.opening_date ?? current.opening_date,
                opening_balance: body.clear_opening ? null : body.opening_balance ?? current.opening_balance,
            };
            saveStore(store);
            return computeAccounts(store).find(a => a.id === id);
        }
        if (method === "DELETE") {
            const transferTo = url.searchParams.get("transfer_to");
            if (transferTo) {
                const migrated: Transaction[] = [];
                for (const t of store.transactions) {
                    if (
                        t.kind === "transfer" &&
                        ((t.account_id === id && t.to_account_id === transferTo) ||
                            (t.account_id === transferTo && t.to_account_id === id))
                    ) {
                        continue;
                    }
                    migrated.push({
                        ...t,
                        account_id: t.account_id === id ? transferTo : t.account_id,
                        to_account_id: t.to_account_id === id ? transferTo : t.to_account_id,
                    });
                }
                store.transactions = migrated;
            } else {
                store.transactions = store.transactions.filter(
                    t => t.account_id !== id && t.to_account_id !== id
                );
            }
            store.accounts.splice(idx, 1);
            if (store.goalAllocations) {
                store.goalAllocations = transferTo
                    ? store.goalAllocations.map(a => (a.account_id === id ? { ...a, account_id: transferTo } : a))
                    : store.goalAllocations.filter(a => a.account_id !== id);
            }
            if (store.recurringBills) {
                store.recurringBills = store.recurringBills.map(b =>
                    b.account_id === id ? { ...b, account_id: transferTo || null } : b
                );
            }
            if (store.valuations) {
                store.valuations = store.valuations.filter(v => v.account_id !== id);
            }
            if (store.settings.default_account_id === id) {
                store.settings.default_account_id = transferTo || store.accounts[0]?.id || null;
            }
            saveStore(store);
            return null;
        }
    }

    // Categories
    if (pathname === "/categories") {
        if (method === "GET") return store.categories;
        if (method === "POST") {
            const id = "cat-" + Date.now();
            const cat: Category = {
                id,
                code: body.code || id.toUpperCase(),
                name: body.name,
                kind: body.kind || "expense",
                icon: body.icon || null,
                parent_id: body.parent_id || null,
                archived: false,
            };
            store.categories.push(cat);
            saveStore(store);
            return cat;
        }
    }
    if (pathname.startsWith("/categories/")) {
        const id = decodeURIComponent(pathname.slice("/categories/".length));
        const idx = store.categories.findIndex(c => c.id === id);
        if (idx === -1) throw new Error("Kategori tidak ditemukan.");
        if (method === "PATCH") {
            store.categories[idx] = { ...store.categories[idx], ...body };
            saveStore(store);
            return store.categories[idx];
        }
        if (method === "DELETE") {
            const transferTo = url.searchParams.get("transfer_to") || null;
            store.transactions = store.transactions.map(t => ({
                ...t,
                category_id: t.category_id === id ? transferTo : t.category_id,
                splits: t.splits?.map(sp => ({
                    ...sp,
                    category_id: sp.category_id === id ? transferTo : sp.category_id,
                })),
            }));
            store.categories = store.categories
                .filter(c => c.id !== id)
                .map(c => ({ ...c, parent_id: c.parent_id === id ? transferTo : c.parent_id }));
            store.budgetSpecs = store.budgetSpecs.filter(b => b.category_id !== id);
            if (store.recurringBills) {
                store.recurringBills = store.recurringBills.map(b =>
                    b.category_id === id ? { ...b, category_id: transferTo } : b
                );
            }
            if (store.merchants) {
                store.merchants = store.merchants.map(m =>
                    m.default_category_id === id ? { ...m, default_category_id: transferTo } : m
                );
            }
            saveStore(store);
            return null;
        }
    }

    // Transactions
    if (pathname === "/transactions") {
        if (method === "GET") {
            const start = url.searchParams.get("start") || "0000-01-01";
            const end = url.searchParams.get("end") || "9999-12-31";
            const q = (url.searchParams.get("q") || "").trim().toLowerCase();
            const accId = url.searchParams.get("account_id") || "";
            const catId = url.searchParams.get("category_id") || "";
            const kind = url.searchParams.get("kind") || "";
            const minAmt = url.searchParams.get("min_amount") ? Number(url.searchParams.get("min_amount")) : null;
            const maxAmt = url.searchParams.get("max_amount") ? Number(url.searchParams.get("max_amount")) : null;
            const limit = url.searchParams.get("limit") ? Number(url.searchParams.get("limit")) : null;
            const offset = url.searchParams.get("offset") ? Number(url.searchParams.get("offset")) : 0;
            const childCatIds = catId
                ? new Set([catId, ...store.categories.filter(c => c.parent_id === catId).map(c => c.id)])
                : null;
            let rows = store.transactions
                .filter(t => t.date >= start && t.date <= end)
                .map(t => decorateTx(t, store))
                .filter(t => {
                    if (accId && t.account_id !== accId && t.to_account_id !== accId) return false;
                    if (kind && t.kind !== kind) return false;
                    if (childCatIds) {
                        const hitDirect = t.category_id && childCatIds.has(t.category_id);
                        const hitSplit = t.splits?.some(s => s.category_id && childCatIds.has(s.category_id));
                        if (!hitDirect && !hitSplit) return false;
                    }
                    if (minAmt != null && t.amount < minAmt) return false;
                    if (maxAmt != null && t.amount > maxAmt) return false;
                    if (q) {
                        const hay = [t.description, t.account_name, t.to_account_name, t.category_name, t.amount, t.date]
                            .join(" ")
                            .toLowerCase();
                        if (!hay.includes(q)) return false;
                    }
                    return true;
                })
                .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
            if (offset > 0) rows = rows.slice(offset);
            if (limit != null) rows = rows.slice(0, limit);
            return rows;
        }
        if (method === "POST") {
            const id = "tx-" + Date.now();
            const tx: Transaction = {
                id,
                date: body.date || today(),
                kind: body.kind || "expense",
                account_id: body.account_id,
                to_account_id: body.to_account_id || null,
                amount: Number(body.amount),
                fee: Number(body.fee || 0),
                description: body.description || "",
                category_id: body.category_id || null,
                original_id: body.original_id || null,
                splits: body.splits || undefined,
                source: "manual",
            };
            store.transactions.unshift(tx);
            saveStore(store);
            return decorateTx(tx, store);
        }
    }
    if (pathname.startsWith("/transactions/")) {
        const id = decodeURIComponent(pathname.slice("/transactions/".length));
        const idx = store.transactions.findIndex(t => t.id === id);
        if (idx === -1) throw new Error("Transaksi tidak ditemukan.");
        if (method === "PUT" || method === "PATCH") {
            store.transactions[idx] = {
                ...store.transactions[idx],
                date: body.date,
                kind: body.kind,
                account_id: body.account_id,
                to_account_id: body.to_account_id || null,
                amount: Number(body.amount),
                fee: Number(body.fee || 0),
                description: body.description || "",
                category_id: body.category_id || null,
                original_id: body.original_id || null,
                splits: body.splits || undefined,
            };
            saveStore(store);
            return decorateTx(store.transactions[idx], store);
        }
        if (method === "DELETE") {
            store.transactions.splice(idx, 1);
            saveStore(store);
            return null;
        }
    }

    // Budgets
    if (pathname === "/budgets") {
        if (method === "GET") {
            const start = url.searchParams.get("start") || today().slice(0, 7) + "-01";
            const end = url.searchParams.get("end") || today();
            return computeBudgets(store, start, end);
        }
        if (method === "POST") {
            const existing = store.budgetSpecs.find(b => b.category_id === body.category_id);
            if (existing) {
                existing.amount = Number(body.amount);
            } else {
                store.budgetSpecs.push({
                    id: "b-" + Date.now(),
                    category_id: body.category_id,
                    amount: Number(body.amount),
                });
            }
            saveStore(store);
            return { category_id: body.category_id, amount: Number(body.amount) };
        }
    }
    if (pathname === "/budgets/transfer" && method === "POST") {
        const fromId = String(body.from_category_id || "");
        const toId = String(body.to_category_id || "");
        const amount = Math.trunc(Number(body.amount || 0));
        if (!fromId || !toId || fromId === toId) {
            throw new Error("Kategori asal dan tujuan harus berbeda.");
        }
        if (!Number.isFinite(amount) || amount <= 0) {
            throw new Error("Nominal geser dana harus lebih besar dari Rp0.");
        }
        const fromCat = store.categories.find(c => c.id === fromId);
        const toCat = store.categories.find(c => c.id === toId);
        if (!fromCat || !toCat || fromCat.kind !== "expense" || toCat.kind !== "expense") {
            throw new Error("Geser dana anggaran hanya berlaku untuk kategori pengeluaran.");
        }
        if (toCat.archived) {
            throw new Error("Kategori tujuan sedang diarsipkan dan tidak dapat menerima anggaran.");
        }
        const fromRow = store.budgetSpecs.find(b => b.category_id === fromId);
        if (!fromRow) {
            throw new Error("Kategori asal belum memiliki anggaran.");
        }
        if (amount >= fromRow.amount) {
            throw new Error(
                `Nominal geser harus lebih kecil dari batas pos ${fromCat.name} (${money(fromRow.amount)}) agar tersisa minimal Rp1.`
            );
        }
        fromRow.amount -= amount;
        let toRow = store.budgetSpecs.find(b => b.category_id === toId);
        if (toRow) {
            toRow.amount += amount;
        } else {
            toRow = { id: "b-" + Date.now(), category_id: toId, amount };
            store.budgetSpecs.push(toRow);
        }
        saveStore(store);
        return {
            amount,
            from_budget: { id: fromRow.id, category_id: fromId, category_name: fromCat.name, amount: fromRow.amount },
            to_budget: { id: toRow.id, category_id: toId, category_name: toCat.name, amount: toRow.amount },
        };
    }
    if (pathname.startsWith("/budgets/")) {
        const id = decodeURIComponent(pathname.slice("/budgets/".length));
        if (method === "DELETE") {
            store.budgetSpecs = store.budgetSpecs.filter(b => b.id !== id && b.category_id !== id);
            saveStore(store);
            return null;
        }
    }

    // Goals & Schemes
    if (pathname === "/goals") {
        if (method === "GET") return computeDemoGoals(store);
        if (method === "POST") {
            const nextGoal: Goal = {
                id: "goal-" + Date.now(),
                name: String(body.name || "").trim(),
                target: Number(body.target || 0),
                reserved: 0,
                target_date: body.target_date || null,
            };
            store.goals = [...(store.goals || []), nextGoal];
            saveStore(store);
            return computeDemoGoals(store).find(g => g.id === nextGoal.id);
        }
    }
    if (pathname.startsWith("/goals/")) {
        const rest = pathname.slice("/goals/".length);
        if (rest.endsWith("/allocate") && method === "POST") {
            const id = decodeURIComponent(rest.slice(0, -"/allocate".length));
            const amount = Number(body.amount || 0);
            const acc = computeAccounts(store).find(a => a.id === body.account_id);
            if (!acc || acc.balance == null) throw new Error("Atur saldo awal dompet terlebih dahulu.");
            if (amount <= 0 || amount > (acc.free_balance ?? 0)) {
                throw new Error(`Saldo bebas ${acc.name} tidak mencukupi.`);
            }
            const allocs = [...effectiveGoalAllocations(store)];
            const ex = allocs.find(a => a.goal_id === id && a.account_id === acc.id);
            if (ex) ex.amount += amount;
            else allocs.push({ goal_id: id, account_id: acc.id, amount });
            store.goalAllocations = allocs;
            saveStore(store);
            return computeDemoGoals(store).find(g => g.id === id);
        }
        if (rest.endsWith("/release") && method === "POST") {
            const id = decodeURIComponent(rest.slice(0, -"/release".length));
            const amount = Number(body.amount || 0);
            const allocs = [...effectiveGoalAllocations(store)];
            const ex = allocs.find(a => a.goal_id === id && a.account_id === body.account_id);
            if (!ex || amount <= 0 || amount > ex.amount) {
                throw new Error("Dana target pada dompet tersebut tidak mencukupi.");
            }
            ex.amount -= amount;
            store.goalAllocations = allocs.filter(a => a.amount > 0);
            saveStore(store);
            return computeDemoGoals(store).find(g => g.id === id);
        }
        const id = decodeURIComponent(rest);
        if (method === "PATCH") {
            store.goals = (store.goals || []).map(g =>
                g.id === id
                    ? {
                          ...g,
                          name: body.name ?? g.name,
                          target: body.target ?? g.target,
                          target_date: body.clear_target_date
                              ? null
                              : "target_date" in body
                                ? body.target_date
                                : g.target_date,
                      }
                    : g
            );
            saveStore(store);
            return computeDemoGoals(store).find(g => g.id === id);
        }
        if (method === "DELETE") {
            store.goals = (store.goals || []).filter(g => g.id !== id);
            store.goalAllocations = effectiveGoalAllocations(store).filter(a => a.goal_id !== id);
            saveStore(store);
            return null;
        }
    }

    if (pathname === "/schemes") {
        if (method === "GET") return store.schemes || [];
        if (method === "POST") {
            const sch: Scheme = {
                id: "sch-" + Date.now(),
                code: body.code || "SCH-" + Date.now(),
                name: String(body.name || "").trim(),
                cycle_day: Number(body.cycle_day || 1),
                rules: (body.rules || []) as SchemeRule[],
                pots: [],
            };
            store.schemes = [...(store.schemes || []), sch];
            saveStore(store);
            return sch;
        }
    }
    if (pathname.startsWith("/schemes/")) {
        const rest = pathname.slice("/schemes/".length);
        const isPreview = rest.endsWith("/preview");
        const isApply = rest.endsWith("/apply");
        if ((isPreview || isApply) && method === "POST") {
            const id = decodeURIComponent(rest.slice(0, isPreview ? -"/preview".length : -"/apply".length));
            const sch = (store.schemes || []).find(s => s.id === id);
            if (!sch) throw new Error("Skema tidak ditemukan.");
            const incomeIds = (body.income_ids || []) as string[];
            const picked = store.transactions.filter(t => incomeIds.includes(t.id) && t.kind === "income");
            const basis = picked.reduce((s, t) => s + t.amount, 0);
            if (basis <= 0) throw new Error("Pilih minimal satu transaksi pemasukan.");
            let left = basis;
            const values = sch.rules.map(r => {
                if (r.mode === "fixed") {
                    left -= r.value;
                    return r.value;
                }
                if (r.mode === "percent") {
                    const v = Math.floor((basis * r.value) / 100);
                    left -= v;
                    return v;
                }
                return 0;
            });
            const remIdx = sch.rules.findIndex(r => r.mode === "remainder");
            if (remIdx >= 0) {
                values[remIdx] = Math.max(0, left);
                left -= values[remIdx];
            }
            const result = {
                basis,
                remaining: left,
                applicable: left >= 0,
                items: sch.rules.map((r, i) => ({ name: r.name, amount: values[i] })),
                revision: `demo-${id}-${basis}`,
            };
            if (isApply) {
                if (left < 0) throw new Error("Rencana melebihi dana pemasukan terpilih.");
                const allocs = [...effectiveGoalAllocations(store)];
                const targetAcc = picked[0]?.account_id || store.settings.default_account_id || "bca";
                sch.rules.forEach((r, i) => {
                    const amt = values[i];
                    if (r.goal_id && amt > 0) {
                        const ex = allocs.find(a => a.goal_id === r.goal_id && a.account_id === targetAcc);
                        if (ex) ex.amount += amt;
                        else allocs.push({ goal_id: r.goal_id, account_id: targetAcc, amount: amt });
                    }
                });
                store.goalAllocations = allocs;
                saveStore(store);
            }
            return result;
        }
        const id = decodeURIComponent(rest);
        if (method === "DELETE") {
            store.schemes = (store.schemes || []).filter(s => s.id !== id);
            saveStore(store);
            return null;
        }
    }

    // Recurring bills & installments
    if (pathname === "/recurring-bills") {
        const range = period(cycleMonthForDate(today(), store.settings.monthly_start_day || 1), store.settings.monthly_start_day || 1);
        if (method === "GET") {
            return computeDemoBills(store, range.end);
        }
        if (method === "POST") {
            const list = Array.isArray(store.recurringBills) ? [...store.recurringBills] : defaultDemoBills();
            const due = body.next_due_date || today();
            const freq = (body.frequency || "monthly") as "monthly" | "weekly" | "yearly";
            const totalInst = body.kind === "installment" ? Number(body.total_installments || 1) : null;
            const paidInst = body.kind === "installment" ? Number(body.paid_installments || 0) : 0;
            const rec: DemoBillRecord = {
                id: "bill-" + Date.now(),
                name: String(body.name || "Tagihan").trim(),
                amount: Number(body.amount),
                frequency: freq,
                due_day: Number(body.due_day || Number(due.slice(8, 10)) || 1),
                next_due_date: due,
                account_id: body.account_id || null,
                category_id: body.category_id || null,
                kind: body.kind === "installment" ? "installment" : "bill",
                total_installments: totalInst,
                paid_installments: paidInst,
                auto_post: !!body.auto_post,
                remind_days_before: Number(body.remind_days_before ?? 3),
                active: totalInst != null && paidInst >= totalInst ? false : body.active !== false,
                note: String(body.note || ""),
            };
            list.push(rec);
            store.recurringBills = list;
            saveStore(store);
            return computeDemoBills(store, range.end).find(x => x.id === rec.id);
        }
    }
    if (pathname.startsWith("/recurring-bills/")) {
        const range = period(cycleMonthForDate(today(), store.settings.monthly_start_day || 1), store.settings.monthly_start_day || 1);
        const list = Array.isArray(store.recurringBills) ? [...store.recurringBills] : defaultDemoBills();
        const rest = pathname.slice("/recurring-bills/".length);
        if ((rest.endsWith("/pay") || rest.endsWith("/skip")) && method === "POST") {
            const isPay = rest.endsWith("/pay");
            const id = decodeURIComponent(rest.slice(0, isPay ? -4 : -5));
            const idx = list.findIndex(x => x.id === id);
            if (idx < 0) throw new Error("Jadwal tagihan tidak ditemukan.");
            const item = { ...list[idx] };
            const prevDue = item.next_due_date;
            if (body.expected_due_date && body.expected_due_date !== prevDue) {
                return {
                    bill: computeDemoBills(store, range.end).find(x => x.id === id),
                    already_processed: true,
                    existing_status: item.last_paid_date === body.expected_due_date ? "paid" : "skipped",
                    ...(isPay ? { paid_due_date: body.expected_due_date } : { skipped_due_date: body.expected_due_date }),
                };
            }
            if (isPay) {
                const accId = body.account_id || item.account_id || store.settings.default_account_id;
                if (!accId) throw new Error("Pilih dompet sumber terlebih dahulu.");
                const amt = Number(body.amount || item.amount);
                const stepDesc =
                    item.kind === "installment" && item.total_installments
                        ? `${item.name} (Cicilan ${Math.min(item.total_installments, item.paid_installments + 1)}/${item.total_installments})`
                        : item.name;
                const tx: Transaction = {
                    id: "tx-bill-" + Date.now(),
                    date: body.date || today(),
                    kind: "expense",
                    account_id: accId,
                    to_account_id: null,
                    amount: amt,
                    fee: 0,
                    description: body.description || stepDesc,
                    category_id: item.category_id,
                    source: "recurring",
                };
                store.transactions.unshift(tx);
                item.last_paid_date = prevDue;
                let completed = false;
                if (item.kind === "installment" && item.total_installments != null) {
                    item.paid_installments = Math.min(item.total_installments, item.paid_installments + 1);
                    if (item.paid_installments >= item.total_installments) {
                        item.active = false;
                        completed = true;
                    } else {
                        item.next_due_date = advanceDemoDueDate(prevDue, item.frequency, item.due_day);
                    }
                } else {
                    item.next_due_date = advanceDemoDueDate(prevDue, item.frequency, item.due_day);
                }
                list[idx] = item;
                store.recurringBills = list;
                saveStore(store);
                return {
                    bill: computeDemoBills(store, range.end).find(x => x.id === id),
                    transaction_id: tx.id,
                    amount: amt,
                    completed,
                    paid_due_date: prevDue,
                };
            }
            item.next_due_date = advanceDemoDueDate(prevDue, item.frequency, item.due_day);
            list[idx] = item;
            store.recurringBills = list;
            saveStore(store);
            return {
                bill: computeDemoBills(store, range.end).find(x => x.id === id),
                skipped_due_date: prevDue,
            };
        }
        const id = decodeURIComponent(rest);
        if (method === "PATCH") {
            const idx = list.findIndex(x => x.id === id);
            if (idx >= 0) {
                const cur = { ...list[idx] };
                if (body.name !== undefined) cur.name = String(body.name).trim();
                if (body.amount !== undefined) cur.amount = Number(body.amount);
                if (body.frequency !== undefined) cur.frequency = body.frequency;
                if (body.due_day !== undefined) cur.due_day = Number(body.due_day);
                if (body.next_due_date !== undefined) cur.next_due_date = body.next_due_date;
                if (body.clear_account) cur.account_id = null;
                else if (body.account_id !== undefined) cur.account_id = body.account_id;
                if (body.clear_category) cur.category_id = null;
                else if (body.category_id !== undefined) cur.category_id = body.category_id;
                if (body.kind !== undefined) cur.kind = body.kind;
                if (cur.kind === "installment") {
                    if (body.total_installments !== undefined) cur.total_installments = Number(body.total_installments);
                    if (body.paid_installments !== undefined) cur.paid_installments = Number(body.paid_installments);
                } else {
                    cur.total_installments = null;
                    cur.paid_installments = 0;
                }
                if (body.auto_post !== undefined) cur.auto_post = !!body.auto_post;
                if (body.remind_days_before !== undefined) cur.remind_days_before = Number(body.remind_days_before);
                if (body.note !== undefined) cur.note = String(body.note);
                if (body.active !== undefined) cur.active = !!body.active;
                if (cur.kind === "installment" && cur.total_installments != null && cur.paid_installments >= cur.total_installments) {
                    cur.active = false;
                }
                list[idx] = cur;
                store.recurringBills = list;
                saveStore(store);
                return computeDemoBills(store, range.end).find(x => x.id === id);
            }
        }
        if (method === "DELETE") {
            store.recurringBills = list.filter(x => x.id !== id);
            saveStore(store);
            return null;
        }
    }

    // Merchant auto-learn dictionary
    if (pathname === "/merchants") {
        if (method === "GET") return computeDemoMerchants(store);
        if (method === "POST") {
            const list = Array.isArray(store.merchants) ? [...store.merchants] : defaultDemoMerchants();
            const label = String(body.name || "").trim();
            const lower = label.toLowerCase();
            const aliases = Array.from(
                new Set([lower, ...(Array.isArray(body.aliases) ? body.aliases : [])].map(s => String(s).trim().toLowerCase()).filter(s => s.length >= 2))
            );
            const idx = list.findIndex(m => m.name.toLowerCase() === lower || m.aliases.includes(lower));
            if (idx >= 0) {
                list[idx] = { ...list[idx], name: label, default_category_id: body.default_category_id, aliases };
                store.merchants = list;
                saveStore(store);
                return computeDemoMerchants(store).find(m => m.id === list[idx].id);
            }
            const rec: MerchantRule = {
                id: "merch-" + Date.now(),
                code: "rule-" + Date.now(),
                name: label,
                default_category_id: body.default_category_id,
                aliases,
            };
            list.push(rec);
            store.merchants = list;
            saveStore(store);
            return computeDemoMerchants(store).find(m => m.id === rec.id);
        }
    }
    if (pathname.startsWith("/merchants/")) {
        const id = decodeURIComponent(pathname.slice("/merchants/".length));
        const list = Array.isArray(store.merchants) ? [...store.merchants] : defaultDemoMerchants();
        if (method === "PATCH") {
            const idx = list.findIndex(m => m.id === id);
            if (idx >= 0) {
                const cur = { ...list[idx] };
                if (body.name !== undefined) cur.name = String(body.name).trim();
                if (body.clear_default_category) cur.default_category_id = null;
                else if (body.default_category_id !== undefined) cur.default_category_id = body.default_category_id;
                if (Array.isArray(body.aliases)) {
                    cur.aliases = Array.from(
                        new Set([cur.name.toLowerCase(), ...body.aliases.map((s: string) => String(s).trim().toLowerCase())].filter(s => s.length >= 2))
                    );
                }
                list[idx] = cur;
                store.merchants = list;
                saveStore(store);
                return computeDemoMerchants(store).find(m => m.id === id);
            }
        }
        if (method === "DELETE") {
            store.merchants = list.filter(m => m.id !== id);
            saveStore(store);
            return null;
        }
    }

    // Analytics trends (6-12 cycles)
    if (pathname === "/analytics/trends" && method === "GET") {
        const cycles = Number(url.searchParams.get("cycles") || 6);
        const anchorMonth = url.searchParams.get("month");
        return computeDemoTrends(store, cycles, anchorMonth);
    }

    if (pathname === "/analytics/health" && method === "GET") {
        const todayIso = today();
        const trends = computeDemoTrends(store, 6, null);
        const cur = trends.series[trends.series.length - 1];
        const accounts = computeAccounts(store, todayIso);
        return computeDemoHealth({
            todayIso,
            trends,
            bills: computeDemoBills(store, cur.end),
            goals: computeDemoGoals(store),
            budgets: computeBudgets(store, cur.start, cur.end),
            wealth: computeDemoWealthOverview(accounts),
            transactions: store.transactions,
        });
    }

    // Summary
    if (pathname === "/summary") {
        const start = url.searchParams.get("start") || today().slice(0, 7) + "-01";
        const end = url.searchParams.get("end") || today();
        return computeSummary(store, start, end);
    }

    // Receipt Auto-Scan in Demo Mode
    if (pathname === "/receipts/scan" && method === "POST") {
        let filename = "Struk Belanja";
        if (body instanceof FormData) {
            const f = body.get("file");
            if (f && typeof (f as File).name === "string") {
                filename = (f as File).name;
            }
        }
        const clean = filename.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
        const isGenericCameraName = /^(img|dsc|image|photo|screenshot|struk|whatsapp|pxl)/i.test(clean);
        const amount = 45000;
        const merchant = clean && !isGenericCameraName ? clean : "Kopi Kenangan & Bakery";
        const catId = inferCategoryClient(
            merchant,
            store.categories,
            store.transactions,
            buildDemoCategoryHints(store.categories, computeDemoMerchants(store))
        );
        const cat = store.categories.find(c => c.id === catId);
        return {
            merchant,
            amount,
            amount_options: [amount, amount + 5000],
            date: today(),
            category_id: cat?.id || "food",
            category_name: cat?.name || "Makan & minum",
        };
    }

    if (pathname === "/reviews") return [];
    if (pathname.startsWith("/reviews/") && pathname.endsWith("/resolve") && method === "POST") {
        if (body.action === "post" && body.transaction) {
            const tx: Transaction = {
                id: "tx-" + Date.now(),
                date: body.transaction.date || today(),
                kind: body.transaction.kind || "expense",
                account_id: body.transaction.account_id,
                to_account_id: body.transaction.to_account_id || null,
                amount: Number(body.transaction.amount),
                fee: Number(body.transaction.fee || 0),
                description: body.transaction.description || "",
                category_id: body.transaction.category_id || null,
                source: "review",
            };
            store.transactions.unshift(tx);
            saveStore(store);
        }
        return { status: body.action === "post" ? "posted" : "ignored" };
    }
    if (pathname === "/connections")
        return [
            { source: "bca", last_received_at: null },
            { source: "gopay", last_received_at: null },
            { source: "telegram", last_received_at: null },
        ];

    throw new Error(`Endpoint sandbox tidak dikenal: ${method} ${pathname}`);
}
