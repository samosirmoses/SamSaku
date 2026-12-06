import {
    BarChart3,
    CalendarClock,
    FolderTree,
    Home,
    PiggyBank,
    ReceiptText,
    Target,
    TrendingUp,
    Wallet,
    type LucideIcon,
} from "lucide-react";

/** Focused menus: each money job has its own page; Profile/Settings stays behind the avatar. */
export type Page =
    | "home"
    | "transactions"
    | "budgets"
    | "bills"
    | "savings"
    | "wallets"
    | "assets"
    | "analytics"
    | "categories"
    | "profile";

export type TxViewMode = "daily" | "calendar" | "monthly" | "reviews";
export type AnalyticsTab = "cycle" | "trends" | "health";
export type ProfileTab = "account" | "reports" | "data" | "users";
/** Legacy tab type exports preserved for reusable sub-views */
export type WealthTab = "wallets" | "goals" | "bills";
export type PlanTab = "budgets" | "bills" | "goals";
export type StatsTab = "cycle" | "trends" | "networth";
export type MastersTab = "wallets" | "categories";
export type SettingsTab = "general" | "reports" | "data";

export const PAGE_LABELS: Record<Page, string> = {
    home: "Beranda",
    transactions: "Transaksi",
    budgets: "Anggaran",
    bills: "Tagihan",
    savings: "Tabungan",
    wallets: "Dompet",
    assets: "Aset & Investasi",
    analytics: "Analisa",
    categories: "Kategori",
    profile: "Profil & Pengaturan",
};

export const PAGE_ICONS: Record<Exclude<Page, "profile">, LucideIcon> = {
    home: Home,
    transactions: ReceiptText,
    budgets: Target,
    bills: CalendarClock,
    savings: PiggyBank,
    wallets: Wallet,
    assets: TrendingUp,
    analytics: BarChart3,
    categories: FolderTree,
};

/** Desktop sidebar groups (all menus visible). */
export const NAV_GROUPS: { label: string | null; pages: Exclude<Page, "profile">[] }[] = [
    { label: null, pages: ["home", "transactions"] },
    { label: "Rencana", pages: ["budgets", "bills", "savings"] },
    { label: "Harta", pages: ["wallets", "assets"] },
    { label: "Wawasan", pages: ["analytics", "categories"] },
];

/** Pages reached on mobile through the "Menu" grid sheet (not in the bottom bar). */
export const MENU_PAGES: Exclude<Page, "profile">[] = [
    "bills",
    "savings",
    "wallets",
    "assets",
    "analytics",
    "categories",
];

/** Pages that follow the selected cycle month (show the `< Bulan >` picker). */
export const CYCLE_PAGES: Page[] = ["home", "analytics", "budgets", "bills"];

const ALL_PAGES = new Set<string>(Object.keys(PAGE_LABELS));

/** Map legacy backend SmartInsight action_page values (and old tabs) onto the focused menus. */
export function resolveLegacyRoute(rawPage: string, rawTab?: string): { page: Page; tab?: string } {
    if (rawPage === "profile" && rawTab === "categories") return { page: "categories" };
    if (ALL_PAGES.has(rawPage)) return { page: rawPage as Page, tab: rawTab };
    if (rawPage === "wealth") {
        if (rawTab === "bills") return { page: "bills" };
        if (rawTab === "goals") return { page: "savings" };
        return { page: "wallets" };
    }
    if (rawPage === "budgets") {
        if (rawTab === "bills") return { page: "bills" };
        if (rawTab === "goals") return { page: "savings" };
        return { page: "budgets" };
    }
    if (rawPage === "stats") {
        if (rawTab === "networth") return { page: "assets" };
        if (rawTab === "trends") return { page: "analytics", tab: "trends" };
        return { page: "analytics", tab: "cycle" };
    }
    if (rawPage === "masters") {
        if (rawTab === "categories") return { page: "categories" };
        return { page: "wallets" };
    }
    if (rawPage === "settings") {
        if (rawTab === "reports") return { page: "profile", tab: "reports" };
        if (rawTab === "data") return { page: "profile", tab: "data" };
        return { page: "profile", tab: "account" };
    }
    return { page: "home" };
}
