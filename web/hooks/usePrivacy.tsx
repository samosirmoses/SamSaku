"use client";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import {
    type MoneyScope,
    PRIVACY_STORAGE_KEY,
    formatDisplayCompact,
    formatDisplayMoney,
    formatScopedMoney,
} from "../lib/privacy";

type PrivacyContextValue = {
    hideBalances: boolean;
    toggleBalancePrivacy: () => void;
    setHideBalances: (next: boolean) => void;
    fmtBalance: (v: number) => string;
    fmtBalanceCompact: (v: number) => string;
    fmtScoped: (v: number, scope: MoneyScope, compact?: boolean) => string;
};

const PrivacyContext = createContext<PrivacyContextValue>({
    hideBalances: false,
    toggleBalancePrivacy: () => {},
    setHideBalances: () => {},
    fmtBalance: v => formatDisplayMoney(v, false),
    fmtBalanceCompact: v => formatDisplayCompact(v, false),
    fmtScoped: (v, _scope, compact) => (compact ? formatDisplayCompact(v, false) : formatDisplayMoney(v, false)),
});

export function PrivacyProvider({ children }: { children: ReactNode }) {
    const [hideBalances, setHideBalancesState] = useState(false);

    useEffect(() => {
        try {
            const saved = localStorage.getItem(PRIVACY_STORAGE_KEY);
            if (saved === "1" || saved === "true") {
                setHideBalancesState(true);
                document.documentElement.setAttribute("data-privacy", "hidden");
            }
        } catch {}
    }, []);

    const setHideBalances = useCallback((next: boolean) => {
        setHideBalancesState(next);
        try {
            localStorage.setItem(PRIVACY_STORAGE_KEY, next ? "1" : "0");
        } catch {}
        if (next) document.documentElement.setAttribute("data-privacy", "hidden");
        else document.documentElement.removeAttribute("data-privacy");
    }, []);

    const toggleBalancePrivacy = useCallback(() => {
        setHideBalancesState(prev => {
            const next = !prev;
            try {
                localStorage.setItem(PRIVACY_STORAGE_KEY, next ? "1" : "0");
            } catch {}
            if (next) document.documentElement.setAttribute("data-privacy", "hidden");
            else document.documentElement.removeAttribute("data-privacy");
            return next;
        });
    }, []);

    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if (!e.altKey || e.ctrlKey || e.metaKey || e.key.toLowerCase() !== "h") return;
            const tag = (e.target as HTMLElement | null)?.tagName;
            if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
            e.preventDefault();
            toggleBalancePrivacy();
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [toggleBalancePrivacy]);

    const fmtBalance = useCallback((v: number) => formatDisplayMoney(v, hideBalances), [hideBalances]);
    const fmtBalanceCompact = useCallback((v: number) => formatDisplayCompact(v, hideBalances), [hideBalances]);
    const fmtScoped = useCallback(
        (v: number, scope: MoneyScope, compact = false) =>
            formatScopedMoney(v, scope, { hideBalances }, compact),
        [hideBalances]
    );

    return (
        <PrivacyContext.Provider
            value={{
                hideBalances,
                toggleBalancePrivacy,
                setHideBalances,
                fmtBalance,
                fmtBalanceCompact,
                fmtScoped,
            }}
        >
            {children}
        </PrivacyContext.Provider>
    );
}

export function usePrivacy() {
    return useContext(PrivacyContext);
}
