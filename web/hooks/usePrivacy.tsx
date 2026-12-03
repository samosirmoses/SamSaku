"use client";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import {
    PRIVACY_STORAGE_KEY,
    formatDisplayCompact,
    formatDisplayMoney,
    maskRupiahInText,
} from "../lib/privacy";

type PrivacyContextValue = {
    hidden: boolean;
    togglePrivacy: () => void;
    setHidden: (next: boolean) => void;
    fmt: (v: number) => string;
    fmtCompact: (v: number) => string;
    maskText: (text: string) => string;
};

const PrivacyContext = createContext<PrivacyContextValue>({
    hidden: false,
    togglePrivacy: () => {},
    setHidden: () => {},
    fmt: v => formatDisplayMoney(v, false),
    fmtCompact: v => formatDisplayCompact(v, false),
    maskText: text => text,
});

export function PrivacyProvider({ children }: { children: ReactNode }) {
    const [hidden, setHiddenState] = useState(false);

    useEffect(() => {
        try {
            const saved = localStorage.getItem(PRIVACY_STORAGE_KEY);
            if (saved === "1" || saved === "true") {
                setHiddenState(true);
                document.documentElement.setAttribute("data-privacy", "hidden");
            }
        } catch {}
    }, []);

    const setHidden = useCallback((next: boolean) => {
        setHiddenState(next);
        try {
            localStorage.setItem(PRIVACY_STORAGE_KEY, next ? "1" : "0");
        } catch {}
        if (next) document.documentElement.setAttribute("data-privacy", "hidden");
        else document.documentElement.removeAttribute("data-privacy");
    }, []);

    const togglePrivacy = useCallback(() => {
        setHiddenState(prev => {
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
            togglePrivacy();
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [togglePrivacy]);

    const fmt = useCallback((v: number) => formatDisplayMoney(v, hidden), [hidden]);
    const fmtCompact = useCallback((v: number) => formatDisplayCompact(v, hidden), [hidden]);
    const maskText = useCallback((text: string) => maskRupiahInText(text, hidden), [hidden]);

    return (
        <PrivacyContext.Provider value={{ hidden, togglePrivacy, setHidden, fmt, fmtCompact, maskText }}>
            {children}
        </PrivacyContext.Provider>
    );
}

export function usePrivacy() {
    return useContext(PrivacyContext);
}
