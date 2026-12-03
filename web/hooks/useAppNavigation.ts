"use client";
import { useCallback, useEffect, useState } from "react";
import type {
    MastersTab,
    Page,
    PlanTab,
    SettingsTab,
    StatsTab,
    TxViewMode,
} from "../components/layout/navigation";

export function useAppNavigation() {
    const [page, setPage] = useState<Page>("home");
    const [txView, setTxViewState] = useState<TxViewMode>("daily");
    const [planTab, setPlanTab] = useState<PlanTab>("budgets");
    const [statsTab, setStatsTab] = useState<StatsTab>("cycle");
    const [mastersTab, setMastersTab] = useState<MastersTab>("wallets");
    const [settingsTab, setSettingsTab] = useState<SettingsTab>("general");
    const [menuOpen, setMenuOpen] = useState(false);
    const [filter, setFilter] = useState("");
    const [accountFilter, setAccountFilter] = useState("");
    const [search, setSearch] = useState("");

    useEffect(() => {
        try {
            const saved = sessionStorage.getItem("samsaku-tx-view");
            if (saved === "daily" || saved === "calendar" || saved === "monthly" || saved === "reviews") {
                setTxViewState(saved);
            }
        } catch {}
    }, []);

    const setTxView = useCallback((next: TxViewMode) => {
        setTxViewState(next);
        try {
            sessionStorage.setItem("samsaku-tx-view", next);
        } catch {}
    }, []);

    const resetFilters = useCallback(() => {
        setFilter("");
        setAccountFilter("");
        setSearch("");
    }, []);

    const nav = useCallback(
        (nextPage: Page, tab?: string) => {
            setPage(nextPage);
            if (nextPage === "transactions" && (tab === "daily" || tab === "calendar" || tab === "monthly" || tab === "reviews")) {
                setTxView(tab);
            } else if (nextPage === "budgets" && (tab === "budgets" || tab === "bills" || tab === "goals")) {
                setPlanTab(tab);
            } else if (nextPage === "stats" && (tab === "cycle" || tab === "trends" || tab === "networth")) {
                setStatsTab(tab);
            } else if (nextPage === "masters" && (tab === "wallets" || tab === "categories")) {
                setMastersTab(tab);
            } else if (nextPage === "settings" && (tab === "general" || tab === "reports" || tab === "data")) {
                setSettingsTab(tab);
            }
            setMenuOpen(false);
            resetFilters();
            window.scrollTo({ top: 0 });
        },
        [setTxView, resetFilters]
    );

    return {
        page,
        txView,
        setTxView,
        planTab,
        setPlanTab,
        statsTab,
        setStatsTab,
        mastersTab,
        setMastersTab,
        settingsTab,
        setSettingsTab,
        menuOpen,
        setMenuOpen,
        filter,
        setFilter,
        accountFilter,
        setAccountFilter,
        search,
        setSearch,
        resetFilters,
        nav,
    };
}
