import { flushSync } from "react-dom";

type ViewTransitionDocument = Document & {
    startViewTransition?: (update: () => void) => unknown;
};

/**
 * Jalankan perubahan state di dalam View Transition bila browser mendukungnya, supaya elemen bernama
 * `view-transition-name` (mis. tinta tab aktif) meluncur ke posisi barunya (UI_UX_RULES §9.4).
 * Tanpa dukungan browser atau dengan prefers-reduced-motion, perubahan langsung dijalankan biasa.
 */
export function withViewTransition(update: () => void): void {
    if (typeof document === "undefined") return update();
    const doc = document as ViewTransitionDocument;
    const reduced = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!doc.startViewTransition || reduced) return update();
    doc.startViewTransition(() => flushSync(update));
}
