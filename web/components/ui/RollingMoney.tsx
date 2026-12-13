"use client";
import NumberFlow from "@number-flow/react";
import { usePrivacy } from "../../hooks/usePrivacy";
import { MASKED_FULL, type MoneyScope } from "../../lib/privacy";

/**
 * Rupiah yang digitnya bergulir saat nilainya berubah (ganti bulan, setelah mencatat atau menyisihkan),
 * lewat NumberFlow. Saat pertama tampil angka langsung benar, tanpa hitungan naik (UI_UX_RULES §9.4).
 * Bentuknya sama dengan money(): `Rp3.700.000`, minus memakai `−` (U+2212). Mode privasi untuk scope
 * `balance` tetap menampilkan `Rp ••••••` statis. prefers-reduced-motion dihormati NumberFlow sendiri.
 */
const FORMAT = { maximumFractionDigits: 0 } as const;
// Kurva --ease-out dan durasi bar progres (≤ 700ms), tanpa pantulan.
const ROLL = { duration: 640, easing: "cubic-bezier(0.22, 1, 0.36, 1)" } as const;
const FADE = { duration: 220, easing: "cubic-bezier(0.22, 1, 0.36, 1)" } as const;

export function RollingMoney({
    value,
    scope = "activity",
    signed = false,
    className,
}: {
    value: number;
    scope?: MoneyScope;
    /** Tulis `+` di depan nilai positif (arus kas masuk, sisa kas). */
    signed?: boolean;
    className?: string;
}) {
    const { hideBalances } = usePrivacy();
    if (hideBalances && scope === "balance") {
        return <span className={className}>{MASKED_FULL}</span>;
    }
    const sign = value < 0 ? "−" : signed && value > 0 ? "+" : "";
    return (
        <NumberFlow
            className={"rolling-money" + (className ? " " + className : "")}
            value={Math.abs(value)}
            locales="id-ID"
            format={FORMAT}
            prefix={`${sign}Rp`}
            transformTiming={ROLL}
            spinTiming={ROLL}
            opacityTiming={FADE}
        />
    );
}
