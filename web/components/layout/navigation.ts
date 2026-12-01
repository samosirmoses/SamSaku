import {
    BarChart3,
    Home,
    ReceiptText,
    Settings as SettingsIcon,
    Target,
    Wallet,
} from "lucide-react";

export type Page = "home" | "transactions" | "budgets" | "stats" | "masters" | "settings";

export type TxViewMode = "daily" | "calendar" | "monthly" | "reviews";
export type PlanTab = "budgets" | "bills" | "goals";
export type StatsTab = "cycle" | "trends" | "networth";
export type MastersTab = "wallets" | "categories";
export type SettingsTab = "general" | "reports" | "data";

export const PAGE_LABELS: Record<Page, string> = {
    home: "Ringkasan",
    transactions: "Transaksi",
    budgets: "Perencanaan",
    stats: "Wawasan",
    masters: "Dompet & Kategori",
    settings: "Pengaturan & Data",
};

export const NAV_LINKS = [
    { page: "home", icon: Home },
    { page: "transactions", icon: ReceiptText },
    { page: "budgets", icon: Target },
    { page: "stats", icon: BarChart3 },
    { page: "masters", icon: Wallet },
    { page: "settings", icon: SettingsIcon },
] as const;
