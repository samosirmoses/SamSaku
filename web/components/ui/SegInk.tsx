"use client";
import { m } from "motion/react";
import { MOTION_EASE_OUT } from "./MotionProvider";

/**
 * Tinta tab aktif. Taruh di dalam tombol aktif pada wadah `.is-glide`; saat tab berganti,
 * tinta meluncur ke tombol baru (Motion layoutId). `id` harus unik per kelompok tab.
 */
export function SegInk({ id }: { id: string }) {
    return (
        <m.span
            layoutId={id}
            className="seg-ink"
            aria-hidden="true"
            transition={{ duration: 0.32, ease: MOTION_EASE_OUT }}
        />
    );
}
