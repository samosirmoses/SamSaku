"use client";
import { Eye, EyeOff } from "lucide-react";
import { usePrivacy } from "../../hooks/usePrivacy";
import type { MoneyScope } from "../../lib/privacy";

export function Money({
    value,
    scope = "activity",
    compact = false,
    prefix = "",
}: {
    value: number;
    scope?: MoneyScope;
    compact?: boolean;
    prefix?: string;
}) {
    const { fmtScoped } = usePrivacy();
    return (
        <>
            {prefix}
            {fmtScoped(value, scope, compact)}
        </>
    );
}

export function BalancePrivacyToggle({ variant = "card" }: { variant?: "hero" | "card" }) {
    const { hideBalances, toggleBalancePrivacy } = usePrivacy();
    const label = hideBalances ? "Tampilkan saldo dompet (Alt+H)" : "Sembunyikan saldo dompet (Alt+H)";
    return (
        <button
            type="button"
            className={"privacy-toggle-inline" + (variant === "card" ? " card-tone" : "")}
            aria-pressed={hideBalances}
            aria-label={label}
            title={label}
            onClick={toggleBalancePrivacy}
        >
            {hideBalances ? <EyeOff size={14} /> : <Eye size={14} />}
        </button>
    );
}
