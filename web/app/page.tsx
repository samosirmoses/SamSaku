"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { BottomNav, PageHeader, SidebarNav, Topbar } from "../components/layout/AppChrome";
import { AppDialogs, type Dialog, type EntryPreset } from "../components/layout/AppDialogs";
import { AppStatusBanners } from "../components/layout/AppStatusBanners";
import { PageContent } from "../components/layout/PageContent";
import { ErrorNote, Modal } from "../components/ui";
import { AppLockOverlay } from "../features/auth/AppLockOverlay";
import { useAppLock } from "../hooks/useAppLock";
import { useAppNavigation } from "../hooks/useAppNavigation";
import { useAuth } from "../hooks/useAuth";
import { useLedgerData } from "../hooks/useLedgerData";
import { useOfflineOutbox } from "../hooks/useOfflineOutbox";
import { PrivacyProvider } from "../hooks/usePrivacy";
import { type RealtimeSyncEvent, useRealtimeSync } from "../hooks/useRealtimeSync";
import { useShareTarget } from "../hooks/useShareTarget";
import { useTheme } from "../hooks/useTheme";
import type { Account, Category, Review, Transaction } from "../lib/domain";
import { mergePendingTransactions } from "../lib/offlineMerge";

type ToastState = { text: string; actionLabel?: string; onAction?: () => void } | null;

function SamSakuAppInner() {
    const { theme, applyTheme } = useTheme();
    const { authed, demoMode, ready, markConnected, logout } = useAuth();
    const appLock = useAppLock();
    const navState = useAppNavigation();
    const { page, menuOpen, setMenuOpen, resetFilters, nav } = navState;
    const {
        month, pickMonth, data: rawData, loading, refreshing, recentIds,
        error, setError, refresh, lastFetchedAt, lastSyncedAt, offlineMode, cachedAt,
    } = useLedgerData({ ready, demoMode });

    const [dialog, setDialog] = useState<Dialog>(null);
    const [toast, setToast] = useState<ToastState>(null);
    const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);
    const [selectedReview, setSelectedReview] = useState<Review | null>(null);
    const [selectedCategory, setSelectedCategory] = useState<Category | null>(null);
    const [selectedAccount, setSelectedAccount] = useState<Account | null>(null);
    const [accountDefaultKind, setAccountDefaultKind] = useState<string>("bank");
    const [entryPreset, setEntryPreset] = useState<EntryPreset>({});

    const showToast = useCallback((text: string, actionLabel?: string, onAction?: () => void) => {
        setToast(text ? { text, actionLabel, onAction } : null);
    }, []);

    const { pendingItems, syncingOutbox, browserOnline, enqueueTransaction, removePendingItem, flushOutbox } =
        useOfflineOutbox({
            ready, authed, demoMode,
            onSynced: count => {
                refresh(true);
                showToast(`${count} transaksi pending berhasil disinkronkan.`);
            },
        });

    const data = useMemo(() => mergePendingTransactions(rawData, pendingItems, month), [rawData, pendingItems, month]);

    const handleRealtimeSync = useCallback(
        (info?: RealtimeSyncEvent) => {
            refresh(true);
            const msg = info?.message;
            const ev = info?.event || "";
            if (msg) {
                if (ev === "telegram:new" || ev.startsWith("event:")) {
                    showToast(msg, "Tinjau →", () => {
                        nav("transactions", "reviews");
                        setToast(null);
                    });
                } else {
                    showToast(msg);
                }
            }
        },
        [refresh, showToast, nav]
    );

    const { live } = useRealtimeSync({ ready, authed, demoMode, lastFetchedAt, onSync: handleRealtimeSync });

    useEffect(() => {
        if (!toast) return;
        const timer = setTimeout(() => setToast(null), 5000);
        return () => clearTimeout(timer);
    }, [toast]);

    useShareTarget({
        ready,
        hasData: !!data,
        authed,
        onOpenLogin: () => setDialog("login"),
        onOpenReceipt: (preset, d) => {
            setEntryPreset(preset);
            setDialog(d);
        },
        onToast: showToast,
    });

    function openDialog(nextDialog: Dialog) {
        setDialog(nextDialog);
    }

    function openEntry(opts: EntryPreset = {}) {
        setEntryPreset(opts);
        setDialog(opts.autoScan ? "receipt" : "entry");
    }

    function finishMutation(message = "Perubahan tersimpan.") {
        setDialog(null);
        setSelectedTx(null);
        setSelectedAccount(null);
        setSelectedCategory(null);
        setSelectedReview(null);
        refresh(true);
        showToast(message);
    }

    async function handleLogout() {
        const errMsg = await logout();
        if (errMsg) {
            showToast(errMsg);
            return;
        }
        appLock.clearLockOnLogout();
        setSelectedTx(null);
        setSelectedReview(null);
        resetFilters();
        setDialog(null);
        refresh();
    }

    async function handleQueueOffline(id: string, payload: Record<string, unknown>) {
        if (!data) return;
        await enqueueTransaction(id, payload, data.accounts, data.categories);
        showToast("Disimpan lokal (Pending) — otomatis terkirim saat online.");
    }

    const startDay = data?.settings?.monthly_start_day || 1;
    const reviewCount = data?.reviews?.length || 0;
    const isOfflineEffective = !demoMode && (!browserOnline || offlineMode);

    return (
        <div className="app-shell">
            <aside className="sidebar">
                <SidebarNav
                    page={page}
                    authed={authed}
                    reviewCount={reviewCount}
                    onNav={p => nav(p)}
                    onAuthAction={() => (authed ? handleLogout() : setDialog("login"))}
                />
            </aside>

            {menuOpen && (
                <Modal title="Navigasi SamSaku" onClose={() => setMenuOpen(false)}>
                    <div className="mobile-side">
                        <SidebarNav
                            page={page}
                            authed={authed}
                            reviewCount={reviewCount}
                            onNav={p => nav(p)}
                            onAuthAction={() => {
                                setMenuOpen(false);
                                if (authed) handleLogout();
                                else setDialog("login");
                            }}
                        />
                    </div>
                </Modal>
            )}

            <main className="workspace">
                <Topbar
                    page={page}
                    theme={theme}
                    ready={ready}
                    demoMode={demoMode}
                    live={live}
                    offlineMode={isOfflineEffective}
                    lockEnabled={Boolean(appLock.config?.enabled)}
                    refreshing={refreshing}
                    lastSyncedAt={lastSyncedAt}
                    reviewCount={reviewCount}
                    onOpenMenu={() => setMenuOpen(true)}
                    onToggleTheme={applyTheme}
                    onOpenMasters={() => nav("masters")}
                    onOpenSettings={() => nav("settings")}
                    onOpenReviews={() => nav("transactions", "reviews")}
                    onOpenLogin={() => setDialog("login")}
                    onLockNow={appLock.lockNow}
                    onRefresh={() => {
                        void flushOutbox();
                        refresh();
                    }}
                />

                <div className="page-body">
                    <AppStatusBanners
                        demoMode={demoMode}
                        offlineMode={offlineMode}
                        browserOnline={browserOnline}
                        cachedAt={cachedAt}
                        pendingItems={pendingItems}
                        syncingOutbox={syncingOutbox}
                        onRetrySync={() => {
                            void flushOutbox();
                            refresh();
                        }}
                        onFlushOutbox={() => void flushOutbox()}
                    />

                    <PageHeader
                        page={page}
                        month={month}
                        startDay={startDay}
                        onPickMonth={m => pickMonth(m, true)}
                        onScanReceipt={() => openEntry({ kind: "expense", autoScan: true })}
                        onNewEntry={() => openEntry()}
                    />

                    {error && (
                        <div className="card" style={{ marginBottom: 18 }}>
                            <ErrorNote message={error} />
                            <div className="btns" style={{ marginTop: 10 }}>
                                <button className="btn" onClick={() => refresh()}>
                                    Coba lagi
                                </button>
                                <button className="btn" onClick={() => setDialog("login")}>
                                    Pengaturan koneksi
                                </button>
                            </div>
                        </div>
                    )}

                    {(!ready || (loading && !data)) && (
                        <div role="status" className="card loading">
                            Memuat data keuangan…
                        </div>
                    )}

                    {data && (
                        <PageContent
                            page={page}
                            data={data}
                            month={month}
                            demoMode={demoMode}
                            theme={theme}
                            txView={navState.txView}
                            setTxView={navState.setTxView}
                            planTab={navState.planTab}
                            setPlanTab={navState.setPlanTab}
                            statsTab={navState.statsTab}
                            setStatsTab={navState.setStatsTab}
                            mastersTab={navState.mastersTab}
                            setMastersTab={navState.setMastersTab}
                            settingsTab={navState.settingsTab}
                            setSettingsTab={navState.setSettingsTab}
                            appLock={appLock}
                            recentIds={recentIds}
                            filter={navState.filter}
                            setFilter={navState.setFilter}
                            accountFilter={navState.accountFilter}
                            setAccountFilter={navState.setAccountFilter}
                            search={navState.search}
                            setSearch={navState.setSearch}
                            onNav={nav}
                            onOpenDialog={d => {
                                if (d === "account") setAccountDefaultKind("bank");
                                openDialog(d);
                            }}
                            onOpenAssetDialog={() => {
                                setSelectedAccount(null);
                                setAccountDefaultKind("investment");
                                openDialog("account");
                            }}
                            onOpenEntry={openEntry}
                            onPickMonth={pickMonth}
                            onRefresh={refresh}
                            onShowToast={showToast}
                            onError={setError}
                            onToggleTheme={applyTheme}
                            onSelectTx={setSelectedTx}
                            onSelectReview={setSelectedReview}
                            onSelectAccount={setSelectedAccount}
                            onSelectCategory={setSelectedCategory}
                        />
                    )}
                </div>
            </main>

            <BottomNav
                page={page}
                reviewCount={reviewCount}
                onNav={p => nav(p)}
                onNewEntry={() => openEntry()}
            />

            {toast && (
                <div className="toast" role="status">
                    <span>{toast.text}</span>
                    {toast.actionLabel && toast.onAction && (
                        <button type="button" className="toast-action-btn" onClick={toast.onAction}>
                            {toast.actionLabel}
                        </button>
                    )}
                </div>
            )}

            <AppDialogs
                dialog={dialog}
                entryPreset={entryPreset}
                accountDefaultKind={accountDefaultKind}
                authed={authed}
                data={data}
                selectedTx={selectedTx}
                selectedAccount={selectedAccount}
                selectedCategory={selectedCategory}
                selectedReview={selectedReview}
                onClose={() => setDialog(null)}
                onOpenDialog={openDialog}
                onFinishMutation={finishMutation}
                onRefresh={refresh}
                onConnected={() => {
                    markConnected();
                    setDialog(null);
                    refresh();
                }}
                onLogout={handleLogout}
                onQueueOffline={handleQueueOffline}
                onRetryPending={async () => {
                    const count = await flushOutbox();
                    if (count > 0) {
                        setDialog(null);
                        setSelectedTx(null);
                    }
                }}
                onRemovePending={async id => {
                    await removePendingItem(id);
                    setDialog(null);
                    setSelectedTx(null);
                    showToast("Transaksi pending dibatalkan dari antrean.");
                }}
                onError={setError}
            />

            {appLock.locked && appLock.config && (
                <AppLockOverlay
                    config={appLock.config}
                    biometricAvailable={appLock.biometricAvailable}
                    authed={authed}
                    onUnlockPin={appLock.unlockWithPin}
                    onUnlockBiometric={appLock.unlockWithBiometric}
                    onForgotLogout={async () => {
                        if (authed) await handleLogout();
                        else appLock.clearLockOnLogout();
                    }}
                />
            )}
        </div>
    );
}

export default function SamSakuApp() {
    return (
        <PrivacyProvider>
            <SamSakuAppInner />
        </PrivacyProvider>
    );
}
