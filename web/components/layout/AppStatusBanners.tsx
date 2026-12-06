"use client";
import { useEffect, useState } from "react";
import { CloudOff, Clock, RefreshCw, Share, Smartphone, X } from "lucide-react";
import type { PendingOutboxItem } from "../../lib/offlineDb";
import {
    detectCurrentIosSafariNonStandalone,
    dismissIosInstallBanner,
    isIosInstallBannerDismissed,
} from "../../lib/pwaDetect";

function formatTimeWib(ts: number | null): string {
    if (!ts) return "";
    try {
        return (
            new Date(ts).toLocaleTimeString("id-ID", {
                hour: "2-digit",
                minute: "2-digit",
                timeZone: "Asia/Jakarta",
            }) + " WIB"
        );
    } catch {
        return "";
    }
}

export function AppStatusBanners({
    demoMode,
    offlineMode,
    browserOnline,
    cachedAt,
    pendingItems,
    syncingOutbox,
    onRetrySync,
    onFlushOutbox,
}: {
    demoMode: boolean;
    offlineMode: boolean;
    browserOnline: boolean;
    cachedAt: number | null;
    pendingItems: PendingOutboxItem[];
    syncingOutbox: boolean;
    onRetrySync: () => void;
    onFlushOutbox: () => void;
}) {
    const [showIosGuide, setShowIosGuide] = useState(false);

    useEffect(() => {
        if (detectCurrentIosSafariNonStandalone() && !isIosInstallBannerDismissed()) {
            setShowIosGuide(true);
        }
    }, []);

    const isOffline = !demoMode && (!browserOnline || offlineMode);
    const hasPending = !demoMode && pendingItems.length > 0;
    const failedCount = pendingItems.filter(p => p.lastError).length;
    const timeLabel = formatTimeWib(cachedAt);

    return (
        <>
            {(isOffline || hasPending) && (
                <div className={"status-banner " + (isOffline ? "offline" : "pending")} role="status">
                    <div className="status-banner-copy">
                        <span className="status-banner-icon">
                            {isOffline ? <CloudOff size={16} /> : <Clock size={16} />}
                        </span>
                        <div>
                            <strong>
                                {isOffline
                                    ? "Mode Offline"
                                    : `${pendingItems.length} transaksi menunggu sinkron (Pending)`}
                            </strong>
                            <small>
                                {isOffline
                                    ? `${timeLabel ? `Data lokal per ${timeLabel}. ` : ""}Catatan baru tetap bisa disimpan ke antrean lokal.`
                                    : failedCount > 0
                                      ? `${failedCount} item butuh perhatian — buka detail transaksi Pending untuk cek atau batalkan.`
                                      : "Akan terkirim otomatis saat koneksi stabil atau klik Kirim sekarang."}
                                {isOffline && hasPending ? ` (${pendingItems.length} menunggu sinkron)` : ""}
                            </small>
                        </div>
                    </div>
                    <div className="btns">
                        {hasPending && browserOnline && (
                            <button
                                type="button"
                                className="btn primary sm"
                                disabled={syncingOutbox}
                                onClick={onFlushOutbox}
                            >
                                <RefreshCw size={13} className={syncingOutbox ? "spin-icon" : ""} />{" "}
                                {syncingOutbox ? "Mengirim…" : "Kirim sekarang"}
                            </button>
                        )}
                        {isOffline && (
                            <button type="button" className="btn sm" onClick={onRetrySync}>
                                <RefreshCw size={13} /> Coba ulang
                            </button>
                        )}
                    </div>
                </div>
            )}

            {showIosGuide && (
                <div className="status-banner ios-guide" role="region" aria-label="Panduan pasang PWA Safari iOS">
                    <div className="status-banner-copy">
                        <span className="status-banner-icon">
                            <Smartphone size={16} />
                        </span>
                        <div>
                            <strong>Pasang SamSaku ke Layar Utama (iOS)</strong>
                            <small>
                                Ketuk ikon <Share size={12} style={{ verticalAlign: "-2px" }} /> <b>Bagikan</b> di
                                Safari lalu pilih <b>Tambah ke Layar Utama</b> agar tampil layar penuh, aman dari
                                pembersihan 7 hari Safari, dan cache offline tetap terjaga.
                                {demoMode
                                    ? " Catatan: penyimpanan tab Safari terpisah dari ikon Layar Utama — hubungkan server agar data selalu sinkron."
                                    : ""}
                            </small>
                        </div>
                    </div>
                    <button
                        type="button"
                        className="icon-btn sm-icon"
                        aria-label="Tutup panduan pasang iOS"
                        onClick={() => {
                            dismissIosInstallBanner();
                            setShowIosGuide(false);
                        }}
                    >
                        <X size={15} />
                    </button>
                </div>
            )}
        </>
    );
}

export type ToastData = { text: string; actionLabel?: string; onAction?: () => void };

export function ToastBar({ toast }: { toast: ToastData | null }) {
    if (!toast) return null;
    return (
        <div className="toast" role="status">
            <span>{toast.text}</span>
            {toast.actionLabel && toast.onAction && (
                <button type="button" className="toast-action-btn" onClick={toast.onAction}>
                    {toast.actionLabel}
                </button>
            )}
        </div>
    );
}
