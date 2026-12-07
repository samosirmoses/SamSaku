"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { get } from "../lib/api";
import type { Review, Transaction } from "../lib/domain";
import { useRealtimeTopics } from "./useRealtimeTopics";

/**
 * Keep read-only detail sheets bound to the freshest /bootstrap snapshot, so a change made on
 * another device (or by Telegram/scheduler) shows up in an open sheet without closing it.
 * For cross-cycle transactions not present in `rows`, re-fetches `GET /v1/transactions/{id}` on realtime updates.
 */
export function useLiveSelection<T extends Transaction | Review>(
    selected: T | null,
    rows: T[] | undefined,
    onGone: () => void,
    /** Changing this (e.g. the cycle month) resets tracking so paging away never counts as "deleted". */
    scopeKey = "",
    /** Optional cross-cycle endpoint prefix (e.g. "/transactions") to keep out-of-cycle items live. */
    fetchPrefix?: string,
): T | null {
    const seenInRows = useRef(false);
    const goneRef = useRef(onGone);
    goneRef.current = onGone;
    const selectedId = selected?.id;
    const [remote, setRemote] = useState<T | null>(null);
    const [rtTick, setRtTick] = useState(0);

    useRealtimeTopics(fetchPrefix === "/transactions" ? ["transactions"] : [], () => setRtTick(v => v + 1));

    const inRows = useMemo(() => {
        if (!selected || !rows) return null;
        return rows.find(r => r.id === selected.id) ?? null;
    }, [selected, rows]);

    useEffect(() => {
        seenInRows.current = false;
        setRemote(null);
    }, [selectedId, scopeKey]);

    useEffect(() => {
        if (!selectedId || !rows) return;
        const present = rows.some(r => r.id === selectedId);
        if (present) {
            seenInRows.current = true;
            setRemote(null);
        } else if (seenInRows.current) {
            seenInRows.current = false;
            goneRef.current();
        }
    }, [selectedId, rows]);

    useEffect(() => {
        if (!fetchPrefix || !selectedId || inRows || rtTick === 0) return;
        let active = true;
        get<T>(`${fetchPrefix}/${encodeURIComponent(selectedId)}`)
            .then(fresh => {
                if (active && fresh) setRemote(fresh);
            })
            .catch((err: unknown) => {
                const status = typeof err === "object" && err !== null ? (err as { status?: number }).status : undefined;
                if (active && status === 404) goneRef.current();
            });
        return () => {
            active = false;
        };
    }, [fetchPrefix, selectedId, inRows, rtTick]);

    return inRows ?? remote ?? selected;
}
