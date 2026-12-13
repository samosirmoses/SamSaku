"use client";
import type { ReactNode } from "react";
import { LazyMotion, MotionConfig } from "motion/react";

/** Kurva --ease-out dari tokens.css, dipakai semua gerak Motion (UI_UX_RULES §9.4). */
export const MOTION_EASE_OUT = [0.22, 1, 0.36, 1] as const;

const loadFeatures = () => import("./motionFeatures").then(mod => mod.default);

/**
 * Pembungkus Motion untuk seluruh app: fitur dimuat lambat, gerak transform dimatikan saat
 * pengguna memilih kurangi gerakan, dan bawaan transisinya tween --dur-base tanpa pegas.
 */
export function MotionProvider({ children }: { children: ReactNode }) {
    return (
        <LazyMotion features={loadFeatures} strict>
            <MotionConfig reducedMotion="user" transition={{ duration: 0.22, ease: MOTION_EASE_OUT }}>
                {children}
            </MotionConfig>
        </LazyMotion>
    );
}
