"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { isNetworkOfflineError, postWithHeaders } from "../lib/api";
import type { Account, Category } from "../lib/domain";
import {
    type PendingOutboxItem,
    deleteOutboxItem,
    listOutboxItems,
    putOutboxItem,
} from "../lib/offlineDb";
import { buildPendingPreviewTransaction } from "../lib/offlineMerge";

export function useOfflineOutbox({
    ready,
    authed,
    demoMode,
    onSynced,
}: {
    ready: boolean;
    authed: boolean;
    demoMode: boolean;
    onSynced: (syncedCount: number) => void;
}) {
    const [pendingItems, setPendingItems] = useState<PendingOutboxItem[]>([]);
    const [syncing, setSyncing] = useState(false);
    const [browserOnline, setBrowserOnline] = useState(true);

    const flushingRef = useRef(false);
    const onSyncedRef = useRef(onSynced);
    onSyncedRef.current = onSynced;

    useEffect(() => {
        if (typeof navigator !== "undefined") setBrowserOnline(navigator.onLine);
        const onOnline = () => setBrowserOnline(true);
        const onOffline = () => setBrowserOnline(false);
        window.addEventListener("online", onOnline);
        window.addEventListener("offline", onOffline);
        return () => {
            window.removeEventListener("online", onOnline);
            window.removeEventListener("offline", onOffline);
        };
    }, []);

    const reloadOutbox = useCallback(async () => {
        if (!ready || !authed || demoMode) {
            setPendingItems([]);
            return [];
        }
        const items = await listOutboxItems();
        setPendingItems(items);
        return items;
    }, [ready, authed, demoMode]);

    useEffect(() => {
        void reloadOutbox();
    }, [reloadOutbox]);

    const enqueueTransaction = useCallback(
        async (
            id: string,
            payload: Record<string, unknown>,
            accounts: Account[],
            categories: Category[]
        ): Promise<PendingOutboxItem> => {
            const item: PendingOutboxItem = {
                id,
                createdAt: Date.now(),
                payload,
                preview: buildPendingPreviewTransaction(id, payload, accounts, categories),
                attempts: 0,
            };
            await putOutboxItem(item);
            await reloadOutbox();
            return item;
        },
        [reloadOutbox]
    );

    const removePendingItem = useCallback(
        async (id: string) => {
            const cleanId = id.startsWith("pending:") ? id.slice("pending:".length) : id;
            await deleteOutboxItem(cleanId);
            await reloadOutbox();
        },
        [reloadOutbox]
    );

    const flushOutbox = useCallback(async (): Promise<number> => {
        if (!ready || !authed || demoMode || flushingRef.current) return 0;
        if (typeof navigator !== "undefined" && !navigator.onLine) return 0;

        const queue = await listOutboxItems();
        if (!queue.length) {
            setPendingItems([]);
            return 0;
        }

        flushingRef.current = true;
        setSyncing(true);
        let syncedCount = 0;

        try {
            for (const item of queue) {
                try {
                    await postWithHeaders("/transactions", item.payload, {
                        "Idempotency-Key": item.id,
                    });
                    await deleteOutboxItem(item.id);
                    syncedCount += 1;
                } catch (err) {
                    if (isNetworkOfflineError(err)) {
                        break;
                    }
                    const msg = err instanceof Error ? err.message : "Gagal menyinkronkan transaksi.";
                    await putOutboxItem({
                        ...item,
                        attempts: (item.attempts || 0) + 1,
                        lastError: msg,
                    });
                }
            }
        } finally {
            flushingRef.current = false;
            setSyncing(false);
            await reloadOutbox();
            if (syncedCount > 0) {
                onSyncedRef.current(syncedCount);
            }
        }
        return syncedCount;
    }, [ready, authed, demoMode, reloadOutbox]);

    // Foreground-driven flush (works reliably on Safari iOS where Background Sync is unsupported)
    useEffect(() => {
        if (!ready || !authed || demoMode) return;
        if (pendingItems.length > 0 && browserOnline) {
            void flushOutbox();
        }
        const onOnline = () => void flushOutbox();
        const onVisible = () => {
            if (document.visibilityState === "visible") void flushOutbox();
        };
        window.addEventListener("online", onOnline);
        document.addEventListener("visibilitychange", onVisible);
        return () => {
            window.removeEventListener("online", onOnline);
            document.removeEventListener("visibilitychange", onVisible);
        };
    }, [ready, authed, demoMode, browserOnline, pendingItems.length, flushOutbox]);

    return {
        pendingItems,
        syncingOutbox: syncing,
        browserOnline,
        enqueueTransaction,
        removePendingItem,
        flushOutbox,
    };
}
