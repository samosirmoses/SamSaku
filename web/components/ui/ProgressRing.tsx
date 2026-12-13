"use client";
import { Check } from "lucide-react";

/** Cincin progres kecil untuk baris target tabungan. Busur terisi searah jarum jam dari atas. */
export function ProgressRing({ pct, size = 46, label }: { pct: number; size?: number; label: string }) {
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    const done = clamped >= 100;
    return (
        <span
            className={"progress-ring" + (done ? " is-done" : "")}
            style={{ width: size, height: size }}
            role="img"
            aria-label={label}
        >
            <svg viewBox="0 0 48 48" aria-hidden="true">
                <circle className="ring-track" cx="24" cy="24" r="20" fill="none" />
                <circle
                    className="ring-arc dial-arc"
                    cx="24"
                    cy="24"
                    r="20"
                    fill="none"
                    pathLength={100}
                    strokeDasharray="100 100"
                    style={{ strokeDashoffset: 100 - clamped }}
                    transform="rotate(-90 24 24)"
                />
            </svg>
            <span className="ring-value" aria-hidden="true">
                {done ? <Check size={16} strokeWidth={2.6} /> : `${clamped}%`}
            </span>
        </span>
    );
}
