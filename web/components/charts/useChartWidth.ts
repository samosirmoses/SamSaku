"use client";
import { useEffect, useRef, useState } from "react";

/**
 * Lebar wadah grafik dalam piksel CSS. Grafik digambar ulang pada lebar aslinya, jadi teks sumbu
 * tidak ikut membesar di desktop seperti SVG ber-viewBox tetap. Nilai 0 sampai wadah terukur.
 */
export function useChartWidth<T extends HTMLElement = HTMLDivElement>() {
    const ref = useRef<T>(null);
    const [width, setWidth] = useState(0);
    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        const measure = () => setWidth(Math.floor(el.getBoundingClientRect().width));
        measure();
        if (typeof ResizeObserver !== "function") return;
        const ro = new ResizeObserver(measure);
        ro.observe(el);
        return () => ro.disconnect();
    }, []);
    return { ref, width };
}
