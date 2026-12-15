"use client";
import dynamic from "next/dynamic";
import { DashboardView } from "../../features/dashboard/DashboardView";
import {
    isAssetAccount,
    type Account,
    type AuthUser,
    type Category,
    type Data,
    type Review,
    type SmartInsight,
    type Transaction,
} from "../../lib/domain";
import { PageSkeleton } from "../ui/PageSkeleton";
import type { AppLockControl } from "../../features/settings/SettingsView";
import type { Dialog, EntryPreset } from "./AppDialogs";
import type { AnalyticsTab, Page, ProfileTab, TxViewMode } from "./navigation";

const LoadingCard = () => <PageSkeleton label="Memuat tampilan" />;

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
const BudgetsPage = dynamic(() => import("../../features/budgets/BudgetsPage").then(m => m.BudgetsPage), {
    loading: LoadingCard,
});
const BillsPage = dynamic(() => import("../../features/bills/BillsPage").then(m => m.BillsPage), { loading: LoadingCard });
const SavingsPage = dynamic(() => import("../../features/savings/SavingsPage").then(m => m.SavingsPage), {
    loading: LoadingCard,
});
const AssetsPage = dynamic(() => import("../../features/assets/AssetsPage").then(m => m.AssetsPage), { loading: LoadingCard });
const CategoriesPage = dynamic(() => import("../../features/categories/CategoriesPage").then(m => m.CategoriesPage), {
    loading: LoadingCard,
});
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
    profileTab,
    setProfileTab,
    appLock,
    recentIds,
    filter,
    setFilter,
    accountFilter,
    setAccountFilter,
    kindFilter,
    setKindFilter,
    search,
    setSearch,
    switchingMonth = false,
    onNav,
    onOpenCashflow,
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
    profileTab: ProfileTab;
    setProfileTab: (next: ProfileTab) => void;
    appLock?: AppLockControl;
    recentIds: Set<string>;
    filter: string;
    setFilter: (v: string) => void;
    accountFilter: string;
    setAccountFilter: (v: string) => void;
    kindFilter?: string;
    setKindFilter?: (v: string) => void;
    search: string;
    setSearch: (v: string) => void;
    switchingMonth?: boolean;
    onNav: (nextPage: string, tab?: string) => void;
    onOpenCashflow?: (kind: "income" | "expense") => void;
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
    const openTx = (t: Transaction) => {
        onSelectTx(t);
        onOpenDialog("detail");
    };
    const done = (msg?: string) => {
        onRefresh(true);
        if (msg) onShowToast(msg);
    };

    const renderPage = () => {
        if (page === "home") {
            return (
                <DashboardView
                    data={data}
                    highlightIds={recentIds}
                    onTx={openTx}
                    onAll={() => onNav("transactions", "daily")}
                    onNavigate={(targetPage: SmartInsight["action_page"] | string, tab?: string) => onNav(targetPage, tab)}
                    onNewEntry={() => onOpenEntry()}
                    onAddAccount={() => {
                        onSelectAccount(null);
                        onOpenDialog("account");
                    }}
                    onOpenCashflow={onOpenCashflow}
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
                    kindFilter={kindFilter}
                    setKindFilter={setKindFilter}
                    search={search}
                    setSearch={setSearch}
                    onOpenTx={openTx}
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
                    onNav={onNav}
                    onPickMonth={m => onPickMonth(m, true)}
                    onOpenTx={openTx}
                    onDone={done}
                />
            );
        }

        if (page === "budgets") return <BudgetsPage data={data} month={month} onNav={p => onNav(p)} onOpenTx={openTx} onDone={done} />;
        if (page === "bills") return <BillsPage data={data} onDone={done} />;
        if (page === "savings") return <SavingsPage data={data} onDone={done} />;
        if (page === "categories") {
            return (
                <CategoriesPage
                    data={data}
                    onEditCategory={c => {
                        onSelectCategory(c);
                        onOpenDialog("edit-category");
                    }}
                    onOpenTx={openTx}
                    onDone={done}
                />
            );
        }

        if (page === "assets") {
            const liquid = data.accounts.find(a => !isAssetAccount(a) && a.id === data.settings?.default_account_id) ||
                data.accounts.find(a => !isAssetAccount(a));
            return (
                <AssetsPage
                    data={data}
                    onBuy={asset => {
                        const target = asset || data.accounts.find(a => isAssetAccount(a));
                        if (!target) return onOpenAssetDialog();
                        onOpenEntry({ kind: "transfer", account_id: liquid?.id, to_account_id: target.id, description: `Beli ${target.name}` });
                    }}
                    onSell={asset =>
                        onOpenEntry({ kind: "transfer", account_id: asset.id, to_account_id: liquid?.id, description: `Jual ${asset.name}` })
                    }
                    onAddAsset={onOpenAssetDialog}
                    onEditAccount={a => {
                        onSelectAccount(a);
                        onOpenDialog("edit-account");
                    }}
                    onOpenTx={openTx}
                    onDone={done}
                />
            );
        }

        if (page === "wallets") {
            return (
                <WealthView
                    data={data}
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
                    onOpenAssets={() => onNav("assets")}
                    onOpenPage={p => onNav(p)}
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
                onOpenCategories={() => onNav("categories")}
                onDone={done}
                onToast={onShowToast}
                onLogout={onLogout}
            />
        );
    };

    return (
        <div className={switchingMonth ? "page-content-switching" : undefined} aria-busy={switchingMonth || undefined}>
            {switchingMonth && (
                <div className="month-switching-pill" role="status" aria-live="polite">
                    Memuat bulan…
                </div>
            )}
            {renderPage()}
        </div>
    );
}
