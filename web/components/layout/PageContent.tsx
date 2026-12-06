"use client";
import dynamic from "next/dynamic";
import { DashboardView } from "../../features/dashboard/DashboardView";
import {
    type Account,
    type AuthUser,
    type Category,
    type Data,
    type Review,
    type SmartInsight,
    type Transaction,
} from "../../lib/domain";
import type { AppLockControl } from "../../features/settings/SettingsView";
import type { Dialog, EntryPreset } from "./AppDialogs";
import type {
    AnalyticsTab,
    Page,
    ProfileTab,
    TxViewMode,
    WealthTab,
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
const AnalyticsView = dynamic(
    () => import("../../features/analytics/AnalyticsView").then(m => m.AnalyticsView),
    { loading: LoadingCard }
);
const WealthView = dynamic(
    () => import("../../features/wealth/WealthView").then(m => m.WealthView),
    { loading: LoadingCard }
);
const ProfileView = dynamic(
    () => import("../../features/profile/ProfileView").then(m => m.ProfileView),
    { loading: LoadingCard }
);

export function PageContent({
    page,
    data,
    month,
    user,
    demoMode,
    theme,
    txView,
    setTxView,
    analyticsTab,
    setAnalyticsTab,
    wealthTab,
    setWealthTab,
    profileTab,
    setProfileTab,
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
    onUserUpdated,
    onLogout,
    onSelectTx,
    onSelectReview,
    onSelectAccount,
    onSelectCategory,
}: {
    page: Page;
    data: Data;
    month: string;
    user: AuthUser | null;
    demoMode: boolean;
    theme: "light" | "dark";
    txView: TxViewMode;
    setTxView: (next: TxViewMode) => void;
    analyticsTab: AnalyticsTab;
    setAnalyticsTab: (next: AnalyticsTab) => void;
    wealthTab: WealthTab;
    setWealthTab: (next: WealthTab) => void;
    profileTab: ProfileTab;
    setProfileTab: (next: ProfileTab) => void;
    appLock?: AppLockControl;
    recentIds: Set<string>;
    filter: string;
    setFilter: (v: string) => void;
    accountFilter: string;
    setAccountFilter: (v: string) => void;
    search: string;
    setSearch: (v: string) => void;
    onNav: (nextPage: string, tab?: string) => void;
    onOpenDialog: (d: Dialog) => void;
    onOpenAssetDialog: () => void;
    onOpenEntry: (opts?: EntryPreset) => void;
    onPickMonth: (month: string, manual?: boolean) => void;
    onRefresh: (silent?: boolean) => void;
    onShowToast: (msg: string) => void;
    onError: (msg: string) => void;
    onToggleTheme: (next: "light" | "dark") => void;
    onUserUpdated: (u: AuthUser) => void;
    onLogout: () => void;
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
                onTx={t => {
                    onSelectTx(t);
                    onOpenDialog("detail");
                }}
                onAll={() => onNav("transactions", "daily")}
                onNavigate={(targetPage: SmartInsight["action_page"] | string, tab?: string) => onNav(targetPage, tab)}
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

    if (page === "analytics") {
        return (
            <AnalyticsView
                data={data}
                month={month}
                tab={analyticsTab}
                setTab={setAnalyticsTab}
                onOpenTx={t => {
                    onSelectTx(t);
                    onOpenDialog("detail");
                }}
                onDone={msg => {
                    onRefresh(true);
                    if (msg) onShowToast(msg);
                }}
            />
        );
    }

    if (page === "wealth") {
        return (
            <WealthView
                data={data}
                tab={wealthTab}
                setTab={setWealthTab}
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
                onAddAsset={onOpenAssetDialog}
                onTransfer={fromAccId => onOpenEntry({ kind: "transfer", account_id: fromAccId })}
                onFilterAccount={accId => {
                    onNav("transactions", "daily");
                    setAccountFilter(accId);
                }}
                onDone={msg => {
                    onRefresh(true);
                    if (msg) onShowToast(msg);
                }}
            />
        );
    }

    return (
        <ProfileView
            data={data}
            month={month}
            tab={profileTab}
            setTab={setProfileTab}
            user={user}
            demoMode={demoMode}
            theme={theme}
            appLock={appLock}
            onUserUpdated={onUserUpdated}
            onToggleTheme={onToggleTheme}
            onPickMonth={onPickMonth}
            onAddCategory={() => onOpenDialog("category")}
            onEditCategory={c => {
                onSelectCategory(c);
                onOpenDialog("edit-category");
            }}
            onDone={msg => {
                onRefresh(true);
                if (msg) onShowToast(msg);
            }}
            onToast={onShowToast}
            onLogout={onLogout}
        />
    );
}
