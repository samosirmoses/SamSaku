"use client";
import { useEffect } from "react";

type BackHandler = () => boolean;

const stack: { id: number; handler: BackHandler }[] = [];
let nextId = 1;
let listenerInstalled = false;
let sentinelActive = false;
let lastExitAttemptAt = 0;
let exitToastCallback: ((msg: string) => void) | null = null;

function pushSentinel() {
    if (typeof window === "undefined") return;
    try {
        window.history.pushState({ samsakuGuard: true, t: Date.now() }, "");
        sentinelActive = true;
    } catch {}
}

function handlePopState() {
    sentinelActive = false;
    // Dispatch from top-most registered layer (Sub-Sheet -> Bottom Sheet -> Drilldown/Subpage -> Home)
    for (let i = stack.length - 1; i >= 0; i--) {
        const consumed = stack[i].handler();
        if (consumed) {
            pushSentinel();
            return;
        }
    }
    // Already on Beranda with no open sheets: double-back exit guard
    const now = Date.now();
    if (now - lastExitAttemptAt < 2500) {
        return;
    }
    lastExitAttemptAt = now;
    pushSentinel();
    exitToastCallback?.("Tekan kembali sekali lagi untuk keluar");
}

function ensureInstalled() {
    if (typeof window === "undefined" || listenerInstalled) return;
    listenerInstalled = true;
    if (!sentinelActive) {
        pushSentinel();
    }
    window.addEventListener("popstate", handlePopState);
}

/** Register a top-level toast notifier for the double-back exit guard on Beranda. */
export function useBackExitGuard(onWarnExit: (msg: string) => void) {
    useEffect(() => {
        ensureInstalled();
        exitToastCallback = onWarnExit;
        return () => {
            if (exitToastCallback === onWarnExit) exitToastCallback = null;
        };
    }, [onWarnExit]);
}

/**
 * Push a layered Back-button handler onto the global history stack.
 * When active=true, pressing hardware/browser Back invokes `onBack()`.
 * Return true from `onBack()` if handled; false to bubble to lower layers.
 */
export function useBackLayer(active: boolean, onBack: () => boolean | void) {
    useEffect(() => {
        if (!active) return;
        ensureInstalled();
        const id = nextId++;
        stack.push({
            id,
            handler: () => {
                const res = onBack();
                return res !== false;
            },
        });
        return () => {
            const idx = stack.findIndex(item => item.id === id);
            if (idx >= 0) stack.splice(idx, 1);
        };
    }, [active, onBack]);
}
