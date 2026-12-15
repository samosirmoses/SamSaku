"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { get, isNetworkOfflineError } from "../lib/api";
import { type Data, cycleMonthForDate, today } from "../lib/domain";
import { loadBootstrapSnapshot, saveBootstrapSnapshot } from "../lib/offlineDb";

const EMPTY_SET = new Set<string>();

export function useLedgerData({ ready, demoMode }: { ready: boolean; demoMode: boolean }) {
    const [month, setMonthState] = useState("");
    const [data, setData] = useState<Data | null>(null);
    const [loading, setLoading] = useState(false);
    const [refreshing, setRefreshing] = useState(false);
    const [switchingMonth, setSwitchingMonth] = useState(false);
    const [error, setError] = useState("");
    const [refreshTick, setRefreshTick] = useState(0);
    const [recentIds, setRecentIds] = useState<Set<string>>(EMPTY_SET);
    const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
    const [offlineMode, setOfflineMode] = useState(false);
    const [cachedAt, setCachedAt] = useState<number | null>(null);

    const loadedMonth = useRef("");
    const userPickedMonth = useRef(false);
    const skipAutoSyncedMonth = useRef("");
    const silentTick = useRef(-1);
    const lastFetchedAt = useRef(0);
    const requestSeq = useRef(0);
    const prevSnapshotIds = useRef<Set<string> | null>(null);
    const prevModeRef = useRef<boolean | null>(null);
    const pulseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        setMonthState(today().slice(0, 7));
        return () => {
            if (pulseTimer.current) clearTimeout(pulseTimer.current);
        };
    }, []);

    const pickMonth = useCallback((nextMonth: string, manual = true) => {
        userPickedMonth.current = manual;
        skipAutoSyncedMonth.current = "";
        setMonthState(nextMonth);
    }, []);

    const refresh = useCallback((silent = false) => {
        setRefreshTick(v => {
            const next = v + 1;
            if (silent) silentTick.current = next;
            return next;
        });
    }, []);

    useEffect(() => {
        if (!month || !ready) return;

        // Avoid redundant 2nd /bootstrap when initial server response updates month for custom monthly_start_day.
        if (skipAutoSyncedMonth.current && skipAutoSyncedMonth.current === month) {
            skipAutoSyncedMonth.current = "";
            return;
        }

        // Clear cached ledger immediately when switching between Sandbox and Authenticated Server.
        let modeChanged = false;
        if (prevModeRef.current !== null && prevModeRef.current !== demoMode) {
            modeChanged = true;
            prevSnapshotIds.current = null;
            loadedMonth.current = "";
            userPickedMonth.current = false;
            setData(null);
            setRecentIds(EMPTY_SET);
            setOfflineMode(false);
            setCachedAt(null);
        }
        prevModeRef.current = demoMode;

        const seq = ++requestSeq.current;
        const isSilent = !modeChanged && silentTick.current === refreshTick && loadedMonth.current === month;
        const sameMonth = loadedMonth.current === month;

        setError("");
        if ((!data || modeChanged) && !isSilent) {
            setLoading(true);
            // Warm instant display from IndexedDB cache on cold launch for authenticated users.
            if (!demoMode) {
                void loadBootstrapSnapshot(month).then(snap => {
                    if (seq !== requestSeq.current || !snap) return;
                    setData(prev => prev ?? snap.data);
                    setCachedAt(snap.cachedAt);
                    setLoading(false);
                });
            }
        } else if (!isSilent) {
            setRefreshing(true);
            if (!sameMonth && loadedMonth.current) {
                setSwitchingMonth(true);
            }
        }

        const params = new URLSearchParams();
        if (userPickedMonth.current) params.set("month", month);
        if (isSilent) params.set("_rt", String(Date.now()));
        const query = params.toString() ? `?${params.toString()}` : "";

        get<Data>("/bootstrap" + query)
            .then(res => {
                if (seq !== requestSeq.current || !res) return;
                const startDay = res.settings?.monthly_start_day || 1;
                const resolvedMonth = res.month || cycleMonthForDate(today(), startDay);

                const nextTxs = res.transactions || res.summary?.transactions || [];
                const nextReviews = res.reviews || [];
                const currentIds = new Set<string>([
                    ...nextTxs.map(t => t.id),
                    ...nextReviews.map(r => r.id),
                ]);

                if (prevSnapshotIds.current && sameMonth) {
                    const added = new Set<string>();
                    for (const id of currentIds) {
                        if (!prevSnapshotIds.current.has(id)) added.add(id);
                    }
                    if (added.size > 0) {
                        setRecentIds(added);
                        if (pulseTimer.current) clearTimeout(pulseTimer.current);
                        pulseTimer.current = setTimeout(() => setRecentIds(EMPTY_SET), 3800);
                    }
                }
                prevSnapshotIds.current = currentIds;

                loadedMonth.current = resolvedMonth;
                const fetchedTs = Date.now();
                lastFetchedAt.current = fetchedTs;
                setLastSyncedAt(fetchedTs);
                setOfflineMode(false);
                setCachedAt(fetchedTs);

                const normalized: Data = {
                    ...res,
                    reviews: nextReviews,
                    transactions: nextTxs,
                    budgets: res.budgets || res.summary?.budgets || [],
                };
                setData(normalized);
                if (!demoMode) {
                    void saveBootstrapSnapshot(resolvedMonth, normalized, fetchedTs);
                }

                if (!userPickedMonth.current && resolvedMonth !== month) {
                    skipAutoSyncedMonth.current = resolvedMonth;
                    setMonthState(resolvedMonth);
                }
            })
            .catch(async e => {
                if (seq !== requestSeq.current) return;
                if (!demoMode && isNetworkOfflineError(e)) {
                    const snap = await loadBootstrapSnapshot(month);
                    if (seq !== requestSeq.current) return;
                    if (snap) {
                        setData(snap.data);
                        setCachedAt(snap.cachedAt);
                        setOfflineMode(true);
                        setError("");
                        return;
                    }
                    setOfflineMode(true);
                }
                if (!isSilent) {
                    setError(e instanceof Error ? e.message : "Gagal memuat data.");
                }
            })
            .finally(() => {
                if (seq === requestSeq.current) {
                    setLoading(false);
                    setRefreshing(false);
                    setSwitchingMonth(false);
                }
            });
    }, [month, ready, demoMode, refreshTick]);

    return {
        month,
        pickMonth,
        data,
        loading,
        refreshing,
        switchingMonth,
        recentIds,
        error,
        setError,
        refresh,
        lastFetchedAt,
        lastSyncedAt,
        offlineMode,
        cachedAt,
    };
}
