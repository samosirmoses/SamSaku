"use client";
import { useCallback, useEffect, useRef } from "react";
import { get } from "../lib/api";
import type { AuthUser } from "../lib/domain";
import { isOwnEcho, needsBootstrap, publishRealtime, publishResync } from "../lib/realtimeBus";
import type { RealtimeSyncEvent } from "./useRealtimeSync";

/** Pushes arriving within this window collapse into ONE silent /bootstrap (e.g. Telegram batch, Excel import). */
const COALESCE_MS = 250;

/**
 * Turns raw WebSocket pushes into UI updates:
 *  - coalesced silent GET /v1/bootstrap for ledger events,
 *  - fan-out to self-fetching panels via realtimeBus,
 *  - profile refresh for profile:* events,
 *  - toasts only for changes made ELSEWHERE (own-tab echoes stay quiet; the tab already toasted).
 */
export function useRealtimeDispatcher({
    refresh,
    onToast,
    onReviewToast,
    onUserUpdated,
}: {
    refresh: (silent?: boolean) => void;
    onToast: (text: string) => void;
    onReviewToast: (text: string) => void;
    onUserUpdated: (user: AuthUser) => void;
}) {
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const cbs = useRef({ refresh, onToast, onReviewToast, onUserUpdated });
    cbs.current = { refresh, onToast, onReviewToast, onUserUpdated };

    useEffect(
        () => () => {
            if (timer.current) clearTimeout(timer.current);
        },
        []
    );

    const scheduleBootstrap = useCallback(() => {
        if (timer.current) return;
        timer.current = setTimeout(() => {
            timer.current = null;
            cbs.current.refresh(true);
        }, COALESCE_MS);
    }, []);

    return useCallback(
        (info?: RealtimeSyncEvent) => {
            if (!info?.event) {
                // Reconnect / resume / back online: pushes may have been missed → reconcile everything.
                scheduleBootstrap();
                publishResync();
                return;
            }
            const ev = info.event;
            if (needsBootstrap(ev)) scheduleBootstrap();
            publishRealtime({ event: ev, message: info.message, origin: info.origin, seq: info.seq });

            if (ev.startsWith("profile:")) {
                get<{ user: AuthUser }>("/auth/me")
                    .then(res => {
                        if (res?.user) cbs.current.onUserUpdated(res.user);
                    })
                    .catch(() => {});
            }

            const msg = info.message;
            if (!msg || isOwnEcho(info)) return;
            if (ev === "telegram:new" || ev.startsWith("event:")) {
                cbs.current.onReviewToast(msg);
            } else {
                cbs.current.onToast(msg);
            }
        },
        [scheduleBootstrap]
    );
}
