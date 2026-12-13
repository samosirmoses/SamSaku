"use client";
import NumberFlow from "@number-flow/react";
import { useEffect, useState } from "react";
import { useSessionIntro } from "../../hooks/useSessionIntro";
import { usePrivacy } from "../../hooks/usePrivacy";
import { MASKED_FULL, type MoneyScope } from "../../lib/privacy";

/**
 * Rupiah yang digitnya bergulir saat nilainya berubah (ganti bulan, setelah mencatat atau menyisihkan),
 * lewat NumberFlow. Saat pertama tampil angka langsung benar, kecuali angka utama yang diberi `intro`: pada
 * tampilan pertamanya di sesi ini angka bergulir naik dari nol sekali, menyusul bloknya muncul (UI_UX_RULES §9.4).
 * Bentuknya sama dengan money(): `Rp3.700.000`, minus memakai `−` (U+2212). Mode privasi untuk scope
 * `balance` tetap menampilkan `Rp ••••••` statis. prefers-reduced-motion dihormati NumberFlow sendiri.
 */
const FORMAT = { maximumFractionDigits: 0 } as const;
// Kurva --ease-out dan durasi bar progres (≤ 700ms), tanpa pantulan.
const ROLL = { duration: 640, easing: "cubic-bezier(0.22, 1, 0.36, 1)" } as const;
const FADE = { duration: 220, easing: "cubic-bezier(0.22, 1, 0.36, 1)" } as const;
// Gulir pembuka: lebih panjang supaya digit sempat terbaca berputar, tetap ≤ 900ms.
const INTRO = { duration: 900, easing: "cubic-bezier(0.22, 1, 0.36, 1)" } as const;
/** Jeda sebelum gulir pembuka: blok induknya baru mulai naik (choreography.css §1). */
export const INTRO_DELAY_MS = 180;

export function RollingMoney({
    value,
    scope = "activity",
    signed = false,
    className,
    intro,
}: {
    value: number;
    scope?: MoneyScope;
    /** Tulis `+` di depan nilai positif (arus kas masuk, sisa kas). */
    signed?: boolean;
    className?: string;
    /** Kunci momen pembuka (mis. `"hero"`): angka bergulir dari nol sekali per sesi untuk kunci ini. */
    intro?: string;
}) {
    const { hideBalances } = usePrivacy();
    const firstView = useSessionIntro(intro);
    const [phase, setPhase] = useState<"armed" | "rolling" | "idle">(firstView ? "armed" : "idle");
    useEffect(() => {
        if (phase === "idle") return;
        const t = window.setTimeout(() => setPhase(phase === "armed" ? "rolling" : "idle"), phase === "armed" ? INTRO_DELAY_MS : INTRO.duration);
        return () => window.clearTimeout(t);
    }, [phase]);
    if (hideBalances && scope === "balance") {
        return <span className={className}>{MASKED_FULL}</span>;
    }
    const sign = value < 0 ? "−" : signed && value > 0 ? "+" : "";
    return (
        <NumberFlow
            className={"rolling-money" + (className ? " " + className : "")}
            value={phase === "armed" ? 0 : Math.abs(value)}
            locales="id-ID"
            format={FORMAT}
            prefix={`${sign}Rp`}
            transformTiming={phase === "idle" ? ROLL : INTRO}
            spinTiming={phase === "idle" ? ROLL : INTRO}
            opacityTiming={FADE}
        />
    );
}
