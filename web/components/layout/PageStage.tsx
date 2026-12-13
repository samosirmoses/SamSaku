"use client";
import { useEffect, useRef, type ReactNode } from "react";

/** Blok yang dikoreografikan: ringkasan halaman, Hero, dan kartu tingkat atas (bukan kartu di dalam kartu). */
const TARGETS = ".page-summary, .hero, .card, .stats-kpi-grid > *";
/** Grafik di dalam blok: tetap terlihat, tetapi baru mulai tergambar saat sebagian besar grafiknya masuk layar. */
const HOLDS = ".chart-box, .asset-alloc-ring";
/** Jeda antarblok saat halaman dibuka, dan berapa blok paling banyak yang ditunda (UI_UX_RULES §9.4). */
const STEP_MS = 70;
const MAX_STEPS = 6;
/** Blok yang masuk layar dalam jendela ini sejak halaman dibuka ikut barisan pembuka. */
const OPENING_MS = 700;

function reducedMotion(): boolean {
    return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Panggung halaman: konten baru muncul berurutan dari atas (ringkasan → kartu), lalu kartu di bawah lipatan
 * muncul saat digulir masuk layar. Animasi di dalam kartu (baris `.cascade`, grafik, bar) menunggu kartunya
 * tampil. Tanpa JS atau dengan `prefers-reduced-motion`, semua tampil langsung.
 */
export function PageStage({ children }: { children: ReactNode }) {
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const stage = ref.current;
        if (!stage || reducedMotion() || typeof IntersectionObserver !== "function") return;
        const start = performance.now();
        const seen = new WeakSet<Element>();
        const timers: number[] = [];
        let openingStep = 0;

        const show = (el: Element, delay: number) => {
            timers.push(
                window.setTimeout(() => {
                    el.classList.add("is-in");
                    el.addEventListener("animationend", e => e.target === el && el.classList.add("is-done"), { once: false });
                }, delay),
            );
        };

        const io = new IntersectionObserver(
            entries => {
                const opening = performance.now() - start < OPENING_MS;
                let batch = 0;
                for (const entry of entries) {
                    if (!entry.isIntersecting) continue;
                    io.unobserve(entry.target);
                    const step = opening ? openingStep++ : batch++;
                    show(entry.target, Math.min(step, MAX_STEPS) * STEP_MS);
                }
            },
            { rootMargin: "0px 0px -6% 0px" },
        );

        const holdIo = new IntersectionObserver(
            entries => {
                for (const entry of entries) {
                    if (!entry.isIntersecting) continue;
                    holdIo.unobserve(entry.target);
                    entry.target.classList.add("is-in");
                }
            },
            { threshold: 0.45 },
        );

        const scan = () => {
            for (const el of stage.querySelectorAll(HOLDS)) {
                if (seen.has(el) || el.closest("dialog")) continue;
                seen.add(el);
                el.classList.add("reveal-hold");
                holdIo.observe(el);
            }
            for (const el of stage.querySelectorAll(TARGETS)) {
                if (seen.has(el) || el.closest("dialog")) continue;
                const outer = el.parentElement?.closest(TARGETS);
                if (outer && stage.contains(outer)) continue;
                seen.add(el);
                el.classList.add("reveal");
                io.observe(el);
            }
        };

        let frame = 0;
        const mo = new MutationObserver(() => {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(scan);
        });
        scan();
        mo.observe(stage, { childList: true, subtree: true });
        return () => {
            mo.disconnect();
            io.disconnect();
            holdIo.disconnect();
            cancelAnimationFrame(frame);
            timers.forEach(t => window.clearTimeout(t));
        };
    }, []);

    return (
        <div ref={ref} className="page-stage">
            {children}
        </div>
    );
}
