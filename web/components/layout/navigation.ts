import {
    BarChart3,
    Home,
    ReceiptText,
    Wallet,
} from "lucide-react";

/** 4 Connected Pillars + dedicated Profile/Settings screen */
export type Page = "home" | "transactions" | "analytics" | "wealth" | "profile";

export type TxViewMode = "daily" | "calendar" | "monthly" | "reviews";
export type AnalyticsTab = "cycle" | "trends" | "health";
export type WealthTab = "wallets" | "goals" | "bills";
export type ProfileTab = "account" | "categories" | "reports" | "data" | "users";
/** Legacy tab type exports preserved for reusable sub-views */
export type PlanTab = "budgets" | "bills" | "goals";
export type StatsTab = "cycle" | "trends" | "networth";
export type MastersTab = "wallets" | "categories";
export type SettingsTab = "general" | "reports" | "data";

export const PAGE_LABELS: Record<Page, string> = {
    home: "Beranda",
    transactions: "Transaksi",
    analytics: "Analisa",
    wealth: "Dompet",
    profile: "Profil & Pengaturan",
};

export const NAV_LINKS = [
    { page: "home", icon: Home },
    { page: "transactions", icon: ReceiptText },
    { page: "analytics", icon: BarChart3 },
    { page: "wealth", icon: Wallet },
] as const;

/** Map legacy backend SmartInsight action_page values onto the 4-pillar architecture. */
export function resolveLegacyRoute(rawPage: string, rawTab?: string): { page: Page; tab?: string } {
    if (rawPage === "home" || rawPage === "transactions" || rawPage === "analytics" || rawPage === "wealth" || rawPage === "profile") {
        return { page: rawPage, tab: rawTab };
    }
    if (rawPage === "budgets") {
        if (rawTab === "bills") return { page: "wealth", tab: "bills" };
        if (rawTab === "goals") return { page: "wealth", tab: "goals" };
        return { page: "analytics", tab: "cycle" };
    }
    if (rawPage === "stats") {
        if (rawTab === "networth") return { page: "wealth", tab: "wallets" };
        if (rawTab === "trends") return { page: "analytics", tab: "trends" };
        return { page: "analytics", tab: "cycle" };
    }
    if (rawPage === "masters") {
        if (rawTab === "categories") return { page: "profile", tab: "categories" };
        return { page: "wealth", tab: "wallets" };
    }
    if (rawPage === "settings") {
        if (rawTab === "reports") return { page: "profile", tab: "reports" };
        if (rawTab === "data") return { page: "profile", tab: "data" };
        return { page: "profile", tab: "account" };
    }
    return { page: "home" };
}
