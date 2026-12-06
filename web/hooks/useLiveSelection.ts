"use client";
import { useEffect, useMemo, useRef } from "react";
import type { Review, Transaction } from "../lib/domain";

/**
 * Keep read-only detail sheets bound to the freshest /bootstrap snapshot, so a change made on
 * another device (or by Telegram/scheduler) shows up in an open sheet without closing it.
 * If the record disappears from a same-scope snapshot it was previously seen in, `onGone` is called once.
 */
export function useLiveSelection<T extends Transaction | Review>(
    selected: T | null,
    rows: T[] | undefined,
    onGone: () => void,
    /** Changing this (e.g. the cycle month) resets tracking so paging away never counts as "deleted". */
    scopeKey = ""
): T | null {
    const seenInRows = useRef(false);
    const goneRef = useRef(onGone);
    goneRef.current = onGone;
    const selectedId = selected?.id;

    const live = useMemo(() => {
        if (!selected || !rows) return selected;
        return rows.find(r => r.id === selected.id) ?? selected;
    }, [selected, rows]);

    useEffect(() => {
        seenInRows.current = false;
    }, [selectedId, scopeKey]);

    useEffect(() => {
        if (!selectedId || !rows) return;
        const present = rows.some(r => r.id === selectedId);
        if (present) {
            seenInRows.current = true;
        } else if (seenInRows.current) {
            seenInRows.current = false;
            goneRef.current();
        }
    }, [selectedId, rows]);

    return live;
}

