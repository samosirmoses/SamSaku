"use client";
import { useId, type ReactNode } from "react";

export type EngravedArtName = "receipt" | "envelope" | "wallet" | "chart" | "calendar";

/**
 * Ilustrasi garis ukir untuk keadaan kosong (UI_UX_RULES §4.6): garis tinta pine dengan arsiran emas
 * seperti gravir pada uang kertas. Digambar langsung sebagai SVG, warnanya ikut token tema.
 */
const ART: Record<EngravedArtName, (hatch: string) => ReactNode> = {
    receipt: hatch => (
        <>
            <path d="M38 12h44v66l-5.5-4-5.5 4-5.5-4-5.5 4-5.5-4-5.5 4-5.5-4-5.5 4z" fill={hatch} className="ea-fill" />
            <path d="M38 12h44v66l-5.5-4-5.5 4-5.5-4-5.5 4-5.5-4-5.5 4-5.5-4-5.5 4z" />
            <path d="M46 24h28M46 32h20M46 40h24M46 52h28" className="ea-thin" />
            <path d="M58 62h16" />
            <circle cx="88" cy="70" r="11" className="ea-paper" />
            <circle cx="88" cy="70" r="11" />
            <circle cx="88" cy="70" r="7.5" className="ea-thin" />
        </>
    ),
    envelope: hatch => (
        <>
            <rect x="36" y="14" width="48" height="34" rx="3" className="ea-paper" />
            <rect x="36" y="14" width="48" height="34" rx="3" />
            <path d="M44 24h22M44 31h14" className="ea-thin" />
            <path d="M24 36h72v40H24z" className="ea-paper" />
            <path d="M24 36l36 24 36-24v40H24z" fill={hatch} className="ea-fill" />
            <path d="M24 36h72v40H24z" />
            <path d="M24 36l36 24 36-24M24 76l26-20M96 76L70 56" className="ea-thin" />
            <circle cx="60" cy="60" r="7" className="ea-paper" />
            <circle cx="60" cy="60" r="7" />
            <circle cx="60" cy="60" r="3.5" className="ea-thin" />
        </>
    ),
    wallet: hatch => (
        <>
            <path d="M30 32l8-16h44l6 16" className="ea-thin" />
            <path d="M36 32l6-11h34l5 11" className="ea-thin" />
            <rect x="20" y="30" width="80" height="50" rx="8" fill={hatch} className="ea-fill" />
            <rect x="20" y="30" width="80" height="50" rx="8" />
            <rect x="72" y="45" width="32" height="20" rx="6" className="ea-paper" />
            <rect x="72" y="45" width="32" height="20" rx="6" />
            <circle cx="82" cy="55" r="3" />
            <path d="M28 40h30" className="ea-thin" />
        </>
    ),
    chart: hatch => (
        <>
            <path d="M24 74V18M24 74h76" />
            <path d="M26 66l16-10 14 5 16-18 22-14v47H26z" fill={hatch} className="ea-fill" />
            <path d="M26 66l16-10 14 5 16-18 22-14" />
            <path d="M24 56h76M24 38h76" className="ea-thin ea-dash" />
            <circle cx="72" cy="43" r="4" className="ea-paper" />
            <circle cx="72" cy="43" r="4" />
            <circle cx="94" cy="29" r="4" className="ea-paper" />
            <circle cx="94" cy="29" r="4" />
        </>
    ),
    calendar: hatch => (
        <>
            <rect x="24" y="20" width="72" height="60" rx="6" className="ea-paper" />
            <path d="M24 26a6 6 0 0 1 6-6h60a6 6 0 0 1 6 6v8H24z" fill={hatch} className="ea-fill" />
            <rect x="24" y="20" width="72" height="60" rx="6" />
            <path d="M24 34h72" />
            <path d="M42 14v12M78 14v12" />
            <path d="M36 46h6M50 46h6M64 46h6M78 46h6M36 58h6M50 58h6M78 58h6M36 70h6M50 70h6M64 70h6" className="ea-thin" />
            <circle cx="67" cy="58" r="7" />
            <circle cx="67" cy="58" r="9.5" className="ea-thin" />
        </>
    ),
};

export function EngravedArt({ name }: { name: EngravedArtName }) {
    const uid = useId().replace(/:/g, "");
    const hatchId = `ea-hatch-${uid}`;
    return (
        <svg className="engraved-art" viewBox="0 0 120 90" aria-hidden="true">
            <defs>
                <pattern id={hatchId} width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                    <line x1="0" y1="0" x2="0" y2="4" className="ea-hatch-line" />
                </pattern>
            </defs>
            <g className="ea-ink">{ART[name](`url(#${hatchId})`)}</g>
        </svg>
    );
}
