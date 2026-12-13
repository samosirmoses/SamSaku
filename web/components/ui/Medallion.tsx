"use client";
import { useId, type ReactNode } from "react";
import { GuillocheRosette } from "./Guilloche";

export type MedallionTone = "pine" | "good" | "fair" | "poor";

/**
 * Medali guilloche: roset emas pudar, lalu bagian sebesar `value` (0–100) "dicetak" dengan tinta searah jarum
 * jam dari atas. Dipakai sebagai satu-satunya dekorasi besar di halamannya (Tabungan, Kesehatan; UI_UX_RULES §4.6).
 */
export function Medallion({
    value,
    headline,
    caption,
    ariaLabel,
    tone = "pine",
    className = "",
}: {
    value: number;
    headline: ReactNode;
    caption: string;
    ariaLabel: string;
    tone?: MedallionTone;
    className?: string;
}) {
    const uid = useId().replace(/:/g, "");
    const clamped = Math.max(0, Math.min(100, Math.round(value)));
    const rosetteId = `rosette-${uid}`;
    const maskId = `ink-${uid}`;
    const dash = { strokeDashoffset: 100 - clamped };
    return (
        <figure className={`medallion tone-${tone} ${className}`.trim()} role="img" aria-label={ariaLabel}>
            <svg viewBox="0 0 120 120" aria-hidden="true">
                <defs>
                    <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="120" height="120">
                        <circle className="dial-arc" cx="60" cy="60" r="30" fill="none" stroke="white" strokeWidth="60" pathLength={100} strokeDasharray="100 100" style={dash} transform="rotate(-90 60 60)" />
                    </mask>
                </defs>
                <g className="medallion-base">
                    <GuillocheRosette id={rosetteId} />
                </g>
                <use href={`#${rosetteId}`} className="medallion-ink" mask={`url(#${maskId})`} />
                {/* Muka polos di tengah supaya angka tetap terbaca di atas ukiran. */}
                <circle className="medallion-face" cx="60" cy="60" r="27" />
                <circle className="medallion-track" cx="60" cy="60" r="57.5" fill="none" />
                <circle className="medallion-arc dial-arc" cx="60" cy="60" r="57.5" fill="none" pathLength={100} strokeDasharray="100 100" style={dash} transform="rotate(-90 60 60)" />
            </svg>
            <figcaption>
                <strong>{headline}</strong>
                <small>{caption}</small>
            </figcaption>
        </figure>
    );
}
