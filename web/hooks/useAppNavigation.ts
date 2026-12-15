"use client";
import { useCallback, useEffect, useState } from "react";
import {
    MENU_PAGES,
    resolveLegacyRoute,
    type AnalyticsTab,
    type Page,
    type ProfileTab,
    type TxViewMode,
} from "../components/layout/navigation";
import { useBackLayer } from "./useBackStack";

export function useAppNavigation() {
    const [page, setPage] = useState<Page>("home");
    const [prevPage, setPrevPage] = useState<Page | null>(null);
    const [txView, setTxViewState] = useState<TxViewMode>("daily");
    const [analyticsTab, setAnalyticsTab] = useState<AnalyticsTab>("cycle");
    const [profileTab, setProfileTab] = useState<ProfileTab>("account");
    const [filter, setFilter] = useState("");
    const [accountFilter, setAccountFilter] = useState("");
    const [kindFilter, setKindFilter] = useState("");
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
        setKindFilter("");
        setSearch("");
    }, []);

    const nav = useCallback(
        (rawPage: string, rawTab?: string) => {
            const { page: nextPage, tab } = resolveLegacyRoute(rawPage, rawTab);
            setPage(current => {
                if (current !== nextPage) {
                    setPrevPage(current);
                }
                return nextPage;
            });
            if (nextPage === "transactions" && (tab === "daily" || tab === "calendar" || tab === "monthly" || tab === "reviews")) {
                setTxView(tab);
            } else if (nextPage === "analytics" && (tab === "cycle" || tab === "trends" || tab === "health")) {
                setAnalyticsTab(tab);
            } else if (nextPage === "profile" && (tab === "account" || tab === "reports" || tab === "data" || tab === "users")) {
                setProfileTab(tab);
            }
            resetFilters();
            window.scrollTo({ top: 0 });
        },
        [setTxView, resetFilters]
    );

    const openCashflow = useCallback(
        (kind: "income" | "expense") => {
            setPage(current => {
                if (current !== "transactions") setPrevPage(current);
                return "transactions";
            });
            setTxView("daily");
            setFilter("");
            setAccountFilter("");
            setSearch("");
            setKindFilter(kind);
            window.scrollTo({ top: 0 });
        },
        [setTxView]
    );

    const hasActiveDrillFilter = page === "transactions" && Boolean(filter || accountFilter || kindFilter || search);
    const isMenuPage = (MENU_PAGES as Page[]).includes(page);
    const canGoBack = page === "profile" || isMenuPage || hasActiveDrillFilter;

    const goBack = useCallback((): boolean => {
        if (hasActiveDrillFilter) {
            resetFilters();
            if (prevPage && prevPage !== "transactions") {
                setPage(prevPage);
                setPrevPage(null);
            }
            return true;
        }
        if (page === "profile" || isMenuPage) {
            const target = prevPage && prevPage !== page ? prevPage : "home";
            setPage(target);
            setPrevPage(null);
            window.scrollTo({ top: 0 });
            return true;
        }
        if (page !== "home") {
            setPage("home");
            setPrevPage(null);
            window.scrollTo({ top: 0 });
            return true;
        }
        return false;
    }, [hasActiveDrillFilter, isMenuPage, page, prevPage, resetFilters]);

    // Wire non-home pages & drill-down filters into the global History Back Stack
    useBackLayer(page !== "home" || hasActiveDrillFilter, goBack);

    return {
        page,
        canGoBack,
        goBack,
        txView,
        setTxView,
        analyticsTab,
        setAnalyticsTab,
        profileTab,
        setProfileTab,
        filter,
        setFilter,
        accountFilter,
        setAccountFilter,
        kindFilter,
        setKindFilter,
        openCashflow,
        search,
        setSearch,
        resetFilters,
        nav,
    };
}
