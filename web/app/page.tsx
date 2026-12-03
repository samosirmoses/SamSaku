"use client";
import { useCallback, useEffect, useState } from "react";
import { BottomNav, PageHeader, SidebarNav, Topbar } from "../components/layout/AppChrome";
import { AppDialogs, type Dialog, type EntryPreset } from "../components/layout/AppDialogs";
import { PageContent } from "../components/layout/PageContent";
import type {
    MastersTab,
    Page,
    PlanTab,
    SettingsTab,
    StatsTab,
    TxViewMode,
} from "../components/layout/navigation";
import { ErrorNote, Modal } from "../components/ui";
import { useAuth } from "../hooks/useAuth";
import { useLedgerData } from "../hooks/useLedgerData";
import { PrivacyProvider } from "../hooks/usePrivacy";
import { type RealtimeSyncEvent, useRealtimeSync } from "../hooks/useRealtimeSync";
import { useTheme } from "../hooks/useTheme";
import type { Account, Category, Review, Transaction } from "../lib/domain";
import { consumeSharedReceipt, hasPendingSharedReceipt } from "../lib/shareTarget";

type ToastState = {
    text: string;
    actionLabel?: string;
    onAction?: () => void;
} | null;

function SamSakuAppInner() {
    const { theme, applyTheme } = useTheme();
    const { authed, demoMode, ready, markConnected, logout } = useAuth();
    const {
        month,
        pickMonth,
        data,
        loading,
        refreshing,
        recentIds,
        error,
        setError,
        refresh,
        lastFetchedAt,
        lastSyncedAt,
    } = useLedgerData({
        ready,
        demoMode,
    });

    const [page, setPage] = useState<Page>("home");
    const [txView, setTxViewState] = useState<TxViewMode>("daily");
    const [planTab, setPlanTab] = useState<PlanTab>("budgets");
    const [statsTab, setStatsTab] = useState<StatsTab>("cycle");
    const [mastersTab, setMastersTab] = useState<MastersTab>("wallets");
    const [settingsTab, setSettingsTab] = useState<SettingsTab>("general");

    const [menuOpen, setMenuOpen] = useState(false);
    const [dialog, setDialog] = useState<Dialog>(null);
    const [toast, setToast] = useState<ToastState>(null);

    const [filter, setFilter] = useState("");
    const [accountFilter, setAccountFilter] = useState("");
    const [search, setSearch] = useState("");

    const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);
    const [selectedReview, setSelectedReview] = useState<Review | null>(null);
    const [selectedCategory, setSelectedCategory] = useState<Category | null>(null);
    const [selectedAccount, setSelectedAccount] = useState<Account | null>(null);
    const [accountDefaultKind, setAccountDefaultKind] = useState<string>("bank");
    const [entryPreset, setEntryPreset] = useState<EntryPreset>({});

    useEffect(() => {
        try {
            const saved = sessionStorage.getItem("samsaku-tx-view");
            if (saved === "daily" || saved === "calendar" || saved === "monthly" || saved === "reviews") {
                setTxViewState(saved);
            }
        } catch {}
    }, []);

    const setTxView = useCallback((next: TxViewMode) => {
        setTxViewState(next);
        try {
            sessionStorage.setItem("samsaku-tx-view", next);
        } catch {}
    }, []);

    const showToast = useCallback((text: string, actionLabel?: string, onAction?: () => void) => {
        setToast(text ? { text, actionLabel, onAction } : null);
    }, []);

    const nav = useCallback(
        (nextPage: Page, tab?: string) => {
            setPage(nextPage);
            if (nextPage === "transactions" && (tab === "daily" || tab === "calendar" || tab === "monthly" || tab === "reviews")) {
                setTxView(tab);
            } else if (nextPage === "budgets" && (tab === "budgets" || tab === "bills" || tab === "goals")) {
                setPlanTab(tab);
            } else if (nextPage === "stats" && (tab === "cycle" || tab === "trends" || tab === "networth")) {
                setStatsTab(tab);
            } else if (nextPage === "masters" && (tab === "wallets" || tab === "categories")) {
                setMastersTab(tab);
            } else if (nextPage === "settings" && (tab === "general" || tab === "reports" || tab === "data")) {
                setSettingsTab(tab);
            }
            setMenuOpen(false);
            setFilter("");
            setAccountFilter("");
            setSearch("");
            window.scrollTo({ top: 0 });
        },
        [setTxView]
    );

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

    const hasData = !!data;
    useEffect(() => {
        if (!ready || !hasData) return;
        let active = true;
        const params = new URLSearchParams(window.location.search);
        if (params.get("share-fallback") === "1") {
            params.delete("share-fallback");
            const qs = params.toString();
            window.history.replaceState({}, "", window.location.pathname + (qs ? `?${qs}` : "") + window.location.hash);
            showToast("Service Worker belum aktif — gunakan tombol Foto Struk untuk memindai bukti.");
        }
        const checkShared = async () => {
            if (!authed) {
                if (await hasPendingSharedReceipt()) {
                    if (!active) return;
                    showToast("Hubungkan server SamSaku untuk memindai bukti yang dibagikan.");
                    setDialog("login");
                }
                return;
            }
            const shared = await consumeSharedReceipt();
            if (!active || !shared) return;
            setEntryPreset({
                kind: "expense",
                autoScan: true,
                sharedFile: shared.file,
                sharedNote: shared.note,
            });
            setDialog("receipt");
            showToast("Bukti diterima dari menu Share — memindai otomatis…");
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
    }, [ready, hasData, authed, showToast]);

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
        setSelectedTx(null);
        setSelectedReview(null);
        setFilter("");
        setAccountFilter("");
        setSearch("");
        setDialog(null);
        refresh();
    }

    const startDay = data?.settings?.monthly_start_day || 1;
    const reviewCount = data?.reviews?.length || 0;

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
                    refreshing={refreshing}
                    lastSyncedAt={lastSyncedAt}
                    reviewCount={reviewCount}
                    onOpenMenu={() => setMenuOpen(true)}
                    onToggleTheme={applyTheme}
                    onOpenMasters={() => nav("masters")}
                    onOpenSettings={() => nav("settings")}
                    onOpenReviews={() => nav("transactions", "reviews")}
                    onOpenLogin={() => setDialog("login")}
                    onRefresh={() => refresh()}
                />

                <div className="page-body">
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
                            txView={txView}
                            setTxView={setTxView}
                            planTab={planTab}
                            setPlanTab={setPlanTab}
                            statsTab={statsTab}
                            setStatsTab={setStatsTab}
                            mastersTab={mastersTab}
                            setMastersTab={setMastersTab}
                            settingsTab={settingsTab}
                            setSettingsTab={setSettingsTab}
                            recentIds={recentIds}
                            filter={filter}
                            setFilter={setFilter}
                            accountFilter={accountFilter}
                            setAccountFilter={setAccountFilter}
                            search={search}
                            setSearch={setSearch}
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
                onError={setError}
            />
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
