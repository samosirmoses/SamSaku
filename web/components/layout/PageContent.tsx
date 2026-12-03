"use client";
import dynamic from "next/dynamic";
import { DashboardView } from "../../features/dashboard/DashboardView";
import {
    type Account,
    type Category,
    type Data,
    type Review,
    type SmartInsight,
    type Transaction,
    cycleMonthForDate,
    today,
} from "../../lib/domain";
import type { Dialog, EntryPreset } from "./AppDialogs";
import type { AppLockControl } from "../../features/settings/SettingsView";
import type {
    MastersTab,
    Page,
    PlanTab,
    SettingsTab,
    StatsTab,
    TxViewMode,
} from "./navigation";

const LoadingCard = () => (
    <div role="status" className="card loading">
        Memuat tampilan…
    </div>
);

const TransactionsView = dynamic(
    () => import("../../features/transactions/TransactionsView").then(m => m.TransactionsView),
    { loading: LoadingCard }
);
const BudgetsView = dynamic(() => import("../../features/budgets/BudgetsView").then(m => m.BudgetsView), {
    loading: LoadingCard,
});
const StatisticsView = dynamic(() => import("../../features/statistics/StatisticsView").then(m => m.StatisticsView), {
    loading: LoadingCard,
});
const MastersView = dynamic(() => import("../../features/masters/MastersView").then(m => m.MastersView), {
    loading: LoadingCard,
});
const SettingsView = dynamic(() => import("../../features/settings/SettingsView").then(m => m.SettingsView), {
    loading: LoadingCard,
});

export function PageContent({
    page,
    data,
    month,
    demoMode,
    theme,
    txView,
    setTxView,
    planTab,
    setPlanTab,
    statsTab,
    setStatsTab,
    mastersTab,
    setMastersTab,
    settingsTab,
    setSettingsTab,
    appLock,
    recentIds,
    filter,
    setFilter,
    accountFilter,
    setAccountFilter,
    search,
    setSearch,
    onNav,
    onOpenDialog,
    onOpenAssetDialog,
    onOpenEntry,
    onPickMonth,
    onRefresh,
    onShowToast,
    onError,
    onToggleTheme,
    onSelectTx,
    onSelectReview,
    onSelectAccount,
    onSelectCategory,
}: {
    page: Page;
    data: Data;
    month: string;
    demoMode: boolean;
    theme: "light" | "dark";
    txView: TxViewMode;
    setTxView: (next: TxViewMode) => void;
    planTab: PlanTab;
    setPlanTab: (next: PlanTab) => void;
    statsTab: StatsTab;
    setStatsTab: (next: StatsTab) => void;
    mastersTab: MastersTab;
    setMastersTab: (next: MastersTab) => void;
    settingsTab: SettingsTab;
    setSettingsTab: (next: SettingsTab) => void;
    appLock?: AppLockControl;
    recentIds: Set<string>;
    filter: string;
    setFilter: (v: string) => void;
    accountFilter: string;
    setAccountFilter: (v: string) => void;
    search: string;
    setSearch: (v: string) => void;
    onNav: (nextPage: Page, tab?: string) => void;
    onOpenDialog: (d: Dialog) => void;
    onOpenAssetDialog: () => void;
    onOpenEntry: (opts?: EntryPreset) => void;
    onPickMonth: (month: string, manual?: boolean) => void;
    onRefresh: (silent?: boolean) => void;
    onShowToast: (msg: string) => void;
    onError: (msg: string) => void;
    onToggleTheme: (next: "light" | "dark") => void;
    onSelectTx: (tx: Transaction | null) => void;
    onSelectReview: (r: Review | null) => void;
    onSelectAccount: (a: Account | null) => void;
    onSelectCategory: (c: Category | null) => void;
}) {
    if (page === "home") {
        return (
            <DashboardView
                data={data}
                highlightIds={recentIds}
                onCategory={name => {
                    onNav("transactions", "daily");
                    setFilter(name);
                }}
                onTx={t => {
                    onSelectTx(t);
                    onOpenDialog("detail");
                }}
                onAll={() => onNav("transactions", "daily")}
                onNavigate={(targetPage: SmartInsight["action_page"], tab?: string) => onNav(targetPage, tab)}
                onAddAccount={() => {
                    onSelectAccount(null);
                    onOpenDialog("account");
                }}
                onFilterAccount={accId => {
                    onNav("transactions", "daily");
                    setAccountFilter(accId);
                }}
                onTransfer={fromAccId => onOpenEntry({ kind: "transfer", account_id: fromAccId })}
                onNewEntry={() => onOpenEntry()}
                onReviewResolved={msg => {
                    onRefresh(true);
                    onShowToast(msg);
                }}
                onError={onError}
            />
        );
    }

    if (page === "transactions") {
        return (
            <TransactionsView
                data={data}
                month={month}
                view={txView}
                setView={setTxView}
                highlightIds={recentIds}
                onPickMonth={m => onPickMonth(m, true)}
                filter={filter}
                setFilter={setFilter}
                accountFilter={accountFilter}
                setAccountFilter={setAccountFilter}
                search={search}
                setSearch={setSearch}
                onOpenTx={t => {
                    onSelectTx(t);
                    onOpenDialog("detail");
                }}
                onAddAtDate={(date, kind) => onOpenEntry({ date, kind: kind || "expense" })}
                onScanAtDate={date => onOpenEntry({ date, kind: "expense", autoScan: true })}
                onTransferAtDate={date => onOpenEntry({ date, kind: "transfer" })}
                onSelectReview={r => {
                    onSelectReview(r);
                    onOpenDialog("review");
                }}
                onReviewResolved={msg => {
                    onRefresh(true);
                    onShowToast(msg);
                }}
            />
        );
    }

    if (page === "budgets") {
        return (
            <BudgetsView
                data={data}
                tab={planTab}
                setTab={setPlanTab}
                onSelectCategory={catName => {
                    onNav("transactions", "daily");
                    setFilter(catName);
                }}
                onDone={msg => {
                    onRefresh(true);
                    onShowToast(msg || "Perencanaan diperbarui.");
                }}
            />
        );
    }

    if (page === "stats") {
        return (
            <StatisticsView
                data={data}
                month={month}
                tab={statsTab}
                setTab={setStatsTab}
                onSelectCategory={catName => {
                    onNav("transactions", "daily");
                    setFilter(catName);
                }}
                onAddAsset={onOpenAssetDialog}
                onDone={msg => {
                    onRefresh(true);
                    if (msg) onShowToast(msg);
                }}
            />
        );
    }

    if (page === "masters") {
        return (
            <MastersView
                data={data}
                tab={mastersTab}
                setTab={setMastersTab}
                onEditAccount={a => {
                    onSelectAccount(a);
                    onOpenDialog("edit-account");
                }}
                onReconcileAccount={a => {
                    onSelectAccount(a);
                    onOpenDialog("reconcile-account");
                }}
                onAddAccount={() => {
                    onSelectAccount(null);
                    onOpenDialog("account");
                }}
                onTransfer={fromAccId => onOpenEntry({ kind: "transfer", account_id: fromAccId })}
                onFilterAccount={accId => {
                    onNav("transactions", "daily");
                    setAccountFilter(accId);
                }}
                onAddCategory={() => onOpenDialog("category")}
                onEditCategory={c => {
                    onSelectCategory(c);
                    onOpenDialog("edit-category");
                }}
                onOpenImport={() => onNav("settings", "data")}
                onDone={msg => {
                    onRefresh(true);
                    if (msg) onShowToast(msg);
                }}
            />
        );
    }

    return (
        <SettingsView
            data={data}
            month={month}
            demoMode={demoMode}
            theme={theme}
            tab={settingsTab}
            setTab={setSettingsTab}
            appLock={appLock}
            onPickMonth={m => onPickMonth(m, true)}
            onOpenLogin={() => onOpenDialog("login")}
            onToggleTheme={onToggleTheme}
            onDone={nextStartDay => {
                if (typeof nextStartDay === "number") {
                    onPickMonth(cycleMonthForDate(today(), nextStartDay), false);
                }
                onRefresh(true);
                onShowToast("Pengaturan & data diperbarui.");
            }}
        />
    );
}
