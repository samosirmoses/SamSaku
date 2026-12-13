"use client";
import type { ReactNode } from "react";

/**
 * Cap "Tercapai" / "Lunas": bingkai ganda miring seperti stempel tinta, dicap sekali saat muncul
 * (`.stamp` di brand.css, tanpa pantulan, mati di prefers-reduced-motion).
 */
export function Stamp({ children, tone = "pine" }: { children: ReactNode; tone?: "pine" | "brass" }) {
    return <span className={`stamp tone-${tone}`}>{children}</span>;
}
