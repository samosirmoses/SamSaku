"use client";
import { useEffect } from "react";
import type { Dialog, EntryPreset } from "../components/layout/AppDialogs";
import { consumeSharedReceipt, hasPendingSharedReceipt } from "../lib/shareTarget";

export function useShareTarget({
    ready,
    hasData,
    authed,
    onOpenLogin,
    onOpenReceipt,
    onToast,
}: {
    ready: boolean;
    hasData: boolean;
    authed: boolean;
    onOpenLogin: () => void;
    onOpenReceipt: (preset: EntryPreset, dialog: Dialog) => void;
    onToast: (msg: string) => void;
}) {
    useEffect(() => {
        if (!ready || !hasData) return;
        let active = true;
        const params = new URLSearchParams(window.location.search);
        if (params.get("share-fallback") === "1") {
            params.delete("share-fallback");
            const qs = params.toString();
            window.history.replaceState({}, "", window.location.pathname + (qs ? `?${qs}` : "") + window.location.hash);
            onToast("Service Worker belum aktif — gunakan tombol Foto Struk untuk memindai bukti.");
        }
        const checkShared = async () => {
            if (!authed) {
                if (await hasPendingSharedReceipt()) {
                    if (!active) return;
                    onToast("Hubungkan server SamSaku untuk memindai bukti yang dibagikan.");
                    onOpenLogin();
                }
                return;
            }
            const shared = await consumeSharedReceipt();
            if (!active || !shared) return;
            onOpenReceipt(
                {
                    kind: "expense",
                    autoScan: true,
                    sharedFile: shared.file,
                    sharedNote: shared.note,
                },
                "receipt"
            );
            onToast("Bukti diterima dari menu Share — memindai otomatis…");
        };
        void checkShared();
        const onVisible = () => {
            if (document.visibilityState === "visible") void checkShared();
        };
        document.addEventListener("visibilitychange", onVisible);
        return () => {
            active = false;
            document.removeEventListener("visibilitychange", onVisible);
        };
    }, [ready, hasData, authed, onOpenLogin, onOpenReceipt, onToast]);
}
