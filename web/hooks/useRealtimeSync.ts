"use client";
import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { getAuthCredentials, wsEndpoint } from "../lib/api";

const VISIBILITY_COOLDOWN_MS = 30_000;
const BASE_RETRY_MS = 1500;
const MAX_RETRY_MS = 30_000;
const SLOW_RETRY_MS = 60_000;
const CLIENT_PING_MS = 25_000;
/** Server pings every 25 s when idle; silence this long means a half-open socket (mobile sleep, NAT drop). */
const STALE_SOCKET_MS = 65_000;
const WATCHDOG_TICK_MS = 10_000;
/** After resume, an OPEN socket must answer a probe ping this fast or it is replaced. */
const PROBE_TIMEOUT_MS = 4_000;
/** Data older than this when the socket first comes up is reconciled once (events may have been missed). */
const FIRST_CONNECT_RECONCILE_MS = 3_000;
const MAX_AUTH_RETRIES = 3;

export type RealtimeSyncEvent = {
    event?: string;
    message?: string;
    origin?: string;
    seq?: number;
};

export type CloseAction = "halt" | "auth" | "slow" | "paused" | "retry";

/**
 * 4403 forbidden origin → stop for good (retrying can never succeed).
 * 4401 bad/expired credential → re-read credentials and retry a few times.
 * 4429 cap / rate-limit → retry slowly instead of giving up forever.
 * 4409 replaced by a newer tab/device → wait until this tab is visible again.
 */
export function classifyClose(code?: number): CloseAction {
    if (code === 4403) return "halt";
    if (code === 4401) return "auth";
    if (code === 4429) return "slow";
    if (code === 4409) return "paused";
    return "retry";
}

export function isFatalCloseCode(code?: number): boolean {
    return classifyClose(code) === "halt";
}

export function computeReconnectDelayMs(attempt: number, rng: () => number = Math.random): number {
    const safeAttempt = Math.max(0, Math.min(attempt, 10));
    const base = Math.min(MAX_RETRY_MS, BASE_RETRY_MS * 2 ** safeAttempt);
    const boundedRng = Math.min(1, Math.max(0, rng()));
    const jitter = 0.75 + 0.5 * boundedRng;
    return Math.round(base * jitter);
}

/** Whether a (re)connect handshake must trigger a reconciling refetch. */
export function shouldReconcileOnConnect(opts: {
    hasConnectedOnce: boolean;
    needsReconcile: boolean;
    lastSeq: number | null;
    serverSeq: number | undefined;
    msSinceFetch: number;
}): boolean {
    const { hasConnectedOnce, needsReconcile, lastSeq, serverSeq, msSinceFetch } = opts;
    if (!hasConnectedOnce) return msSinceFetch > FIRST_CONNECT_RECONCILE_MS;
    if (needsReconcile) {
        // Same server sequence → nothing happened while we were away; skip the extra /bootstrap.
        if (typeof serverSeq === "number" && lastSeq !== null && serverSeq === lastSeq) return false;
        return true;
    }
    return typeof serverSeq === "number" && lastSeq !== null && serverSeq !== lastSeq;
}

export function useRealtimeSync({
    ready,
    authed,
    demoMode,
    lastFetchedAt,
    onSync,
}: {
    ready: boolean;
    authed: boolean;
    demoMode: boolean;
    lastFetchedAt: MutableRefObject<number>;
    /** Called with the push payload, or with no argument for a full reconcile. */
    onSync: (info?: RealtimeSyncEvent) => void;
}) {
    const [live, setLive] = useState(false);
    const liveRef = useRef(false);
    const onSyncRef = useRef(onSync);
    onSyncRef.current = onSync;

    useEffect(() => {
        if (!ready || !authed || demoMode) {
            liveRef.current = false;
            setLive(false);
            return;
        }
        const url = wsEndpoint();
        if (!url) return;

        let active = true;
        let ws: WebSocket | null = null;
        let connecting = false;
        let halted = false;
        let paused = false;
        let retryAttempt = 0;
        let authRetries = 0;
        let hasConnectedOnce = false;
        let needsReconcile = false;
        let lastSeq: number | null = null;
        let lastInboundAt = 0;
        let retryTimer: ReturnType<typeof setTimeout> | null = null;
        let probeTimer: ReturnType<typeof setTimeout> | null = null;
        let pingTimer: ReturnType<typeof setInterval> | null = null;

        const setLiveState = (next: boolean) => {
            if (liveRef.current === next) return;
            liveRef.current = next;
            setLive(next);
        };

        const clearRetry = () => {
            if (retryTimer) {
                clearTimeout(retryTimer);
                retryTimer = null;
            }
        };

        const clearProbe = () => {
            if (probeTimer) {
                clearTimeout(probeTimer);
                probeTimer = null;
            }
        };

        const scheduleReconnect = (delay = computeReconnectDelayMs(retryAttempt++)) => {
            if (!active || halted || paused || retryTimer) return;
            retryTimer = setTimeout(() => {
                retryTimer = null;
                void connect();
            }, delay);
        };

        /** Drop a socket we no longer trust; its onclose schedules the reconnect. */
        const recycle = (socket: WebSocket) => {
            needsReconcile = true;
            try {
                socket.close(4000, "stale");
            } catch {}
            if (ws === socket) {
                ws = null;
                setLiveState(false);
                scheduleReconnect(0);
            }
        };

        const connect = async () => {
            if (!active || halted || connecting) return;
            if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
                return;
            }
            clearRetry();
            paused = false;
            connecting = true;
            try {
                const creds = await getAuthCredentials().catch(() => null);
                if (!active || halted) return;
                if (!creds) {
                    // Session not ready yet (cold start, token refresh) — try again instead of going silent.
                    scheduleReconnect(computeReconnectDelayMs(Math.max(3, retryAttempt++)));
                    return;
                }
                if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
                    return;
                }
                let socket: WebSocket;
                try {
                    socket = new WebSocket(url);
                } catch {
                    scheduleReconnect();
                    return;
                }
                ws = socket;
                socket.onopen = () => {
                    if (!active || ws !== socket) {
                        socket.close();
                        return;
                    }
                    lastInboundAt = Date.now();
                    socket.send(JSON.stringify({ type: "auth", ...creds }));
                };
                socket.onmessage = ev => {
                    if (!active || ws !== socket) return;
                    lastInboundAt = Date.now();
                    clearProbe();
                    if (ev.data === "pong") return;
                    let msg: Record<string, unknown>;
                    try {
                        msg = JSON.parse(String(ev.data || "{}"));
                    } catch {
                        return;
                    }
                    const serverSeq = typeof msg.seq === "number" ? msg.seq : undefined;
                    if (msg.type === "connected") {
                        setLiveState(true);
                        retryAttempt = 0;
                        authRetries = 0;
                        const reconcile = shouldReconcileOnConnect({
                            hasConnectedOnce,
                            needsReconcile,
                            lastSeq,
                            serverSeq,
                            msSinceFetch: Date.now() - lastFetchedAt.current,
                        });
                        needsReconcile = false;
                        hasConnectedOnce = true;
                        if (serverSeq !== undefined) lastSeq = serverSeq;
                        if (reconcile) onSyncRef.current();
                        if (pingTimer) clearInterval(pingTimer);
                        pingTimer = setInterval(() => {
                            if (ws === socket && socket.readyState === WebSocket.OPEN) {
                                socket.send(JSON.stringify({ type: "ping" }));
                            }
                        }, CLIENT_PING_MS);
                    } else if (msg.type === "ping") {
                        socket.send(JSON.stringify({ type: "pong" }));
                    } else if (msg.type === "sync") {
                        if (serverSeq !== undefined) lastSeq = serverSeq;
                        onSyncRef.current({
                            event: typeof msg.event === "string" ? msg.event : undefined,
                            message: typeof msg.message === "string" && msg.message.trim() ? msg.message.trim() : undefined,
                            origin: typeof msg.origin === "string" ? msg.origin : undefined,
                            seq: serverSeq,
                        });
                    }
                };
                socket.onclose = ev => {
                    if (ws !== socket) return;
                    ws = null;
                    clearProbe();
                    if (pingTimer) {
                        clearInterval(pingTimer);
                        pingTimer = null;
                    }
                    if (!active) return;
                    if (hasConnectedOnce) needsReconcile = true;
                    setLiveState(false);
                    const action = classifyClose(ev.code);
                    if (action === "halt") {
                        halted = true;
                        clearRetry();
                        return;
                    }
                    if (action === "auth") {
                        if (++authRetries > MAX_AUTH_RETRIES) {
                            // Wait for the next foreground/online signal instead of hammering a bad credential.
                            paused = true;
                            return;
                        }
                        scheduleReconnect(computeReconnectDelayMs(retryAttempt++ + 2));
                        return;
                    }
                    if (action === "slow") {
                        scheduleReconnect(SLOW_RETRY_MS);
                        return;
                    }
                    if (action === "paused") {
                        if (document.visibilityState === "visible") {
                            scheduleReconnect(SLOW_RETRY_MS / 2);
                        } else {
                            paused = true;
                        }
                        return;
                    }
                    scheduleReconnect();
                };
                socket.onerror = () => {
                    socket.close();
                };
            } finally {
                connecting = false;
            }
        };

        /** On resume, prove the socket is alive; a phone waking from sleep often holds a dead OPEN socket. */
        const probeOrReconnect = () => {
            if (!active || halted) return;
            const socket = ws;
            if (socket && socket.readyState === WebSocket.OPEN) {
                if (probeTimer) return;
                const sentAt = Date.now();
                try {
                    socket.send(JSON.stringify({ type: "ping" }));
                } catch {
                    recycle(socket);
                    return;
                }
                probeTimer = setTimeout(() => {
                    probeTimer = null;
                    if (ws === socket && lastInboundAt < sentAt) recycle(socket);
                }, PROBE_TIMEOUT_MS);
                return;
            }
            if (!socket || socket.readyState === WebSocket.CLOSED || socket.readyState === WebSocket.CLOSING) {
                paused = false;
                retryAttempt = 0;
                authRetries = 0;
                clearRetry();
                void connect();
            }
        };

        const watchdog = setInterval(() => {
            const socket = ws;
            if (!active || !socket || socket.readyState !== WebSocket.OPEN) return;
            if (Date.now() - lastInboundAt > STALE_SOCKET_MS) recycle(socket);
        }, WATCHDOG_TICK_MS);

        const onVisible = () => {
            if (document.visibilityState !== "visible") return;
            const stale = Date.now() - lastFetchedAt.current > VISIBILITY_COOLDOWN_MS;
            if (!liveRef.current || stale) {
                onSyncRef.current();
            }
            probeOrReconnect();
        };

        const onOffline = () => {
            needsReconcile = true;
            setLiveState(false);
        };

        const onOnline = () => {
            if (!active) return;
            onSyncRef.current();
            const socket = ws;
            if (socket && socket.readyState === WebSocket.OPEN) {
                // The old socket survived the network switch only on paper; replace it.
                recycle(socket);
                return;
            }
            probeOrReconnect();
        };

        const onPageShow = (ev: PageTransitionEvent) => {
            if (ev.persisted) onVisible();
        };

        void connect();
        document.addEventListener("visibilitychange", onVisible);
        window.addEventListener("online", onOnline);
        window.addEventListener("offline", onOffline);
        window.addEventListener("pageshow", onPageShow);
        return () => {
            active = false;
            liveRef.current = false;
            setLive(false);
            document.removeEventListener("visibilitychange", onVisible);
            window.removeEventListener("online", onOnline);
            window.removeEventListener("offline", onOffline);
            window.removeEventListener("pageshow", onPageShow);
            clearRetry();
            clearProbe();
            clearInterval(watchdog);
            if (pingTimer) clearInterval(pingTimer);
            const socket = ws;
            ws = null;
            socket?.close();
        };
    }, [ready, authed, demoMode, lastFetchedAt]);

    return { live };
}
