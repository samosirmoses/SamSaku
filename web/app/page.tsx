"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PageHeader, SidebarNav, Topbar } from "../components/layout/AppChrome";
import { BottomNav, NavSheets, countDueBills } from "../components/layout/MobileNav";
import { AppDialogs, type Dialog, type EntryPreset } from "../components/layout/AppDialogs";
import { AppStatusBanners, ToastBar, type ToastData } from "../components/layout/AppStatusBanners";
import { PageContent } from "../components/layout/PageContent";
import { PageStage } from "../components/layout/PageStage";
import { ErrorNote } from "../components/ui";
import { AppLockOverlay } from "../features/auth/AppLockOverlay";
import { AuthScreen } from "../features/auth/AuthScreen";
import { useAppLock } from "../hooks/useAppLock";
import { useAppNavigation } from "../hooks/useAppNavigation";
import { useAuth } from "../hooks/useAuth";
import { useBackExitGuard } from "../hooks/useBackStack";
import { useLedgerData } from "../hooks/useLedgerData";
import { useLiveSelection } from "../hooks/useLiveSelection";
import { useOfflineOutbox } from "../hooks/useOfflineOutbox";
import { PrivacyProvider } from "../hooks/usePrivacy";
import { useRealtimeDispatcher } from "../hooks/useRealtimeDispatcher";
import { useRealtimeSync } from "../hooks/useRealtimeSync";
import { useShareTarget } from "../hooks/useShareTarget";
import { useTheme } from "../hooks/useTheme";
import type { Account, Category, Review, Transaction } from "../lib/domain";
import { mergePendingTransactions } from "../lib/offlineMerge";

type ToastState = ToastData | null;

function SamSakuAppInner() {
    const { theme, applyTheme } = useTheme();
    const { authed, demoMode, needsSetup, user, setUser, ready, markConnected, enterDemoMode, exitDemoMode, logout } = useAuth();
    const appLock = useAppLock();
    const navState = useAppNavigation();
    const { page, canGoBack, goBack, resetFilters, nav } = navState;
    const canLoadLedger = ready && ((authed && !needsSetup) || demoMode);
    const { month, pickMonth, data: rawData, loading, refreshing, recentIds, error, setError, refresh, lastFetchedAt, lastSyncedAt, offlineMode, cachedAt } =
        useLedgerData({ ready: canLoadLedger, demoMode });

    const [dialog, setDialog] = useState<Dialog>(null);
    const [toast, setToast] = useState<ToastState>(null);
    const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);
    const [selectedReview, setSelectedReview] = useState<Review | null>(null);
    const [selectedCategory, setSelectedCategory] = useState<Category | null>(null);
    const [selectedAccount, setSelectedAccount] = useState<Account | null>(null);
    const [accountDefaultKind, setAccountDefaultKind] = useState<string>("bank");
    const [entryPreset, setEntryPreset] = useState<EntryPreset>({});
    const [navSheet, setNavSheet] = useState<"menu" | "quick" | null>(null);

    const showToast = useCallback((text: string, actionLabel?: string, onAction?: () => void) => {
        setToast(text ? { text, actionLabel, onAction } : null);
    }, []);

    useBackExitGuard(showToast);

    const { pendingItems, syncingOutbox, browserOnline, enqueueTransaction, removePendingItem, flushOutbox } =
        useOfflineOutbox({
            ready: canLoadLedger,
            authed,
            demoMode,
            onSynced: count => {
                refresh(true);
                showToast(`${count} transaksi pending berhasil disinkronkan.`);
            },
        });

    const data = useMemo(() => mergePendingTransactions(rawData, pendingItems, month), [rawData, pendingItems, month]);

    const handleRealtimeSync = useRealtimeDispatcher({
        refresh,
        onToast: showToast,
        onReviewToast: msg =>
            showToast(msg, "Tinjau →", () => {
                nav("transactions", "reviews");
                setToast(null);
            }),
        onUserUpdated: setUser,
    });

    const liveTx = useLiveSelection(selectedTx, data?.transactions, () => {
        if (dialog !== "detail") return;
        setDialog(null);
        setSelectedTx(null);
        showToast("Transaksi ini sudah dihapus dari perangkat lain.");
    }, month, "/transactions");
    useLiveSelection(selectedReview, data?.reviews, () => {
        if (dialog !== "review") return;
        setDialog(null);
        setSelectedReview(null);
        showToast("Draf ini sudah diproses dari perangkat lain.");
    }, month);

    const { live } = useRealtimeSync({
        ready: canLoadLedger,
        authed,
        demoMode,
        lastFetchedAt,
        onSync: handleRealtimeSync,
    });

    useEffect(() => {
        if (!toast) return;
        const timer = setTimeout(() => setToast(null), 4500);
        return () => clearTimeout(timer);
    }, [toast]);

    useShareTarget({
        ready: canLoadLedger,
        hasData: !!data,
        authed,
        onOpenLogin: () => setDialog("login"),
        onOpenReceipt: (preset, d) => {
            setEntryPreset(preset);
            setDialog(d);
        },
        onToast: showToast,
    });

    const openDialog = (nextDialog: Dialog) => setDialog(nextDialog);

    function openEntry(opts: EntryPreset = {}) {
        setEntryPreset(opts);
        setDialog(opts.autoScan ? "receipt" : "entry");
    }

    function openAssetDialog() {
        setSelectedAccount(null);
        setAccountDefaultKind("investment");
        setDialog("account");
    }

    const syncNow = () => {
        void flushOutbox();
        refresh();
    };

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
        if (demoMode) {
            exitDemoMode();
            resetFilters();
            setDialog(null);
            return;
        }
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
    }

    async function handleQueueOffline(id: string, payload: Record<string, unknown>) {
        if (!data) return;
        await enqueueTransaction(id, payload, data.accounts, data.categories);
        showToast("Disimpan lokal (Pending) — otomatis terkirim saat online.");
    }

    if (!ready) {
        return (
            <div className="auth-screen-shell">
                <div className="auth-brand-head"><img src="/icon.svg" alt="SamSaku" /><p>Memuat SamSaku…</p></div>
            </div>
        );
    }

    if ((!authed || needsSetup) && !demoMode) {
        return (
            <AuthScreen
                needsSetup={needsSetup}
                onAuthenticated={u => {
                    markConnected(u);
                    nav("home");
                }}
                onEnterDemo={() => {
                    enterDemoMode();
                    nav("home");
                }}
            />
        );
    }

    const startDay = data?.settings?.monthly_start_day || 1;
    const reviewCount = data?.reviews?.length || 0;
    const dueBillsCount = countDueBills(data);
    const isOfflineEffective = !demoMode && (!browserOnline || offlineMode);

    return (
        <div className="app-shell">
            <aside className="sidebar">
                <SidebarNav
                    page={page}
                    user={user}
                    demoMode={demoMode}
                    reviewCount={reviewCount}
                    dueBillsCount={dueBillsCount}
                    onNav={p => nav(p)}
                    onNewEntry={() => openEntry()}
                    onOpenProfile={() => nav("profile")}
                    onAuthAction={handleLogout}
                />
            </aside>

            <main className="workspace">
                <Topbar
                    page={page}
                    canGoBack={canGoBack}
                    onGoBack={goBack}
                    theme={theme}
                    demoMode={demoMode}
                    user={user}
                    live={live}
                    offlineMode={isOfflineEffective}
                    lockEnabled={Boolean(appLock.config?.enabled)}
                    refreshing={refreshing}
                    lastSyncedAt={lastSyncedAt}
                    onToggleTheme={applyTheme}
                    onOpenProfile={() => nav("profile")}
                    onLockNow={appLock.lockNow}
                    onRefresh={syncNow}
                />

                <div className={`page-body${page === "home" ? " is-home" : ""}`}>
                    <AppStatusBanners
                        demoMode={demoMode}
                        offlineMode={offlineMode}
                        browserOnline={browserOnline}
                        cachedAt={cachedAt}
                        pendingItems={pendingItems}
                        syncingOutbox={syncingOutbox}
                        onRetrySync={syncNow}
                        onFlushOutbox={() => void flushOutbox()}
                    />

                    <PageStage key={page}>
                    <PageHeader
                        page={page}
                        month={month}
                        startDay={startDay}
                        onPickMonth={m => pickMonth(m, true)}
                        onScanReceipt={() => openEntry({ kind: "expense", autoScan: true })}
                        onNewEntry={() => openEntry()}
                    />

                    {error && (
                        <div className="card" style={{ marginBottom: "var(--space-18)" }}>
                            <ErrorNote message={error} />
                            <div className="btns" style={{ marginTop: "var(--space-10)" }}>
                                <button type="button" className="btn" onClick={() => refresh()}>
                                    Coba lagi
                                </button>
                                <button type="button" className="btn" onClick={() => setDialog("login")}>
                                    Masuk ulang
                                </button>
                            </div>
                        </div>
                    )}

                    {loading && !data && <div role="status" className="card loading">Memuat data keuangan…</div>}

                    {data && (
                        <PageContent
                            page={page}
                            data={data}
                            month={month}
                            user={user}
                            demoMode={demoMode}
                            theme={theme}
                            txView={navState.txView}
                            setTxView={navState.setTxView}
                            analyticsTab={navState.analyticsTab}
                            setAnalyticsTab={navState.setAnalyticsTab}
                            profileTab={navState.profileTab}
                            setProfileTab={navState.setProfileTab}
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
                            onOpenAssetDialog={openAssetDialog}
                            onOpenEntry={openEntry}
                            onPickMonth={pickMonth}
                            onRefresh={refresh}
                            onShowToast={showToast}
                            onError={setError}
                            onToggleTheme={applyTheme}
                            onUserUpdated={setUser}
                            onLogout={handleLogout}
                            onSelectTx={setSelectedTx}
                            onSelectReview={setSelectedReview}
                            onSelectAccount={setSelectedAccount}
                            onSelectCategory={setSelectedCategory}
                        />
                    )}
                    </PageStage>
                </div>
            </main>

            <BottomNav
                page={page}
                reviewCount={reviewCount}
                menuBadge={dueBillsCount}
                onNav={p => nav(p)}
                onNewEntry={() => openEntry()}
                onOpenQuick={() => setNavSheet("quick")}
                onOpenMenu={() => setNavSheet("menu")}
            />

            <NavSheets
                sheet={navSheet}
                page={page}
                data={data}
                dueBillsCount={dueBillsCount}
                onClose={() => setNavSheet(null)}
                onNav={nav}
                onOpenEntry={openEntry}
                onAddAsset={openAssetDialog}
            />

            <ToastBar toast={toast} />

            <AppDialogs
                dialog={dialog}
                entryPreset={entryPreset}
                accountDefaultKind={accountDefaultKind}
                authed={authed}
                data={data}
                selectedTx={dialog === "detail" ? liveTx : selectedTx}
                selectedAccount={selectedAccount}
                selectedCategory={selectedCategory}
                selectedReview={selectedReview}
                onClose={() => setDialog(null)}
                onOpenDialog={openDialog}
                onFinishMutation={finishMutation}
                onRefresh={refresh}
                onConnected={u => {
                    markConnected(u);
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
                    onForgotLogout={handleLogout}
                />
            )}
        </div>
    );
}

export default function Page() {
    return (
        <PrivacyProvider>
            <SamSakuAppInner />
        </PrivacyProvider>
    );
}
