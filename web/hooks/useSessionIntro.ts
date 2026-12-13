"use client";
import { useEffect, useState } from "react";

const PREFIX = "samsaku:intro:";
const memory = new Set<string>();

function seen(key: string): boolean {
    try {
        return window.sessionStorage.getItem(PREFIX + key) === "1" || memory.has(key);
    } catch {
        return memory.has(key);
    }
}

function markSeen(key: string) {
    memory.add(key);
    try {
        window.sessionStorage.setItem(PREFIX + key, "1");
    } catch {
        /* Penyimpanan sesi tidak tersedia: cukup diingat di memori. */
    }
}

/**
 * `true` hanya pada tampilan pertama `key` di sesi tab ini (UI_UX_RULES §9.4: momen pembuka sekali per sesi).
 * Mati di `prefers-reduced-motion`. Tanpa `key` selalu `false`. Dibaca saat mount, ditandai sesudahnya,
 * jadi mount ganda StrictMode tetap mendapat nilai yang sama.
 */
export function useSessionIntro(key?: string): boolean {
    const [intro] = useState(() => {
        if (!key || typeof window === "undefined") return false;
        if (typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
        return !seen(key);
    });
    useEffect(() => {
        if (intro && key) markSeen(key);
    }, [intro, key]);
    return intro;
}
