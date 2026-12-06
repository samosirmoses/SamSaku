"use client";
import { useEffect, useRef } from "react";
import { type RealtimeMessage, type RealtimeTopic, subscribeRealtime } from "../lib/realtimeBus";

/**
 * Re-run `onChange` whenever a realtime push touches one of `topics`.
 * Bursts are coalesced (default 400 ms) so a 200-row import triggers one refetch, not 200.
 */
export function useRealtimeTopics(
    topics: readonly RealtimeTopic[],
    onChange: (msg: RealtimeMessage) => void,
    { enabled = true, debounceMs = 400 }: { enabled?: boolean; debounceMs?: number } = {}
) {
    const cbRef = useRef(onChange);
    cbRef.current = onChange;
    const key = topics.join(",");

    useEffect(() => {
        if (!enabled) return;
        const wanted = new Set(key.split(","));
        let timer: ReturnType<typeof setTimeout> | null = null;
        let last: RealtimeMessage | null = null;
        const unsubscribe = subscribeRealtime((msg, msgTopics) => {
            if (!msgTopics.some(t => wanted.has(t))) return;
            last = msg;
            if (timer) clearTimeout(timer);
            timer = setTimeout(() => {
                timer = null;
                if (last) cbRef.current(last);
            }, debounceMs);
        });
        return () => {
            unsubscribe();
            if (timer) clearTimeout(timer);
        };
    }, [key, enabled, debounceMs]);
}
