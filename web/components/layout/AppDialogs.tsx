"use client";
import dynamic from "next/dynamic";
import type { Account, AuthUser, Category, Data, Review, Transaction } from "../../lib/domain";
import { Modal } from "../ui";

const LoginModal = dynamic(() => import("../../features/auth/LoginModal").then(m => m.LoginModal));
const EntryForm = dynamic(() => import("../../features/transactions/EntryForm").then(m => m.EntryForm));
const TransactionDetailModal = dynamic(
    () => import("../../features/transactions/TransactionDetailModal").then(m => m.TransactionDetailModal)
);
const MasterForm = dynamic(() => import("../../features/masters/MasterForm").then(m => m.MasterForm));
const ReconcileAccountModal = dynamic(
    () => import("../../features/masters/ReconcileAccountModal").then(m => m.ReconcileAccountModal)
);
const CategoryEdit = dynamic(() => import("../../features/masters/CategoryEdit").then(m => m.CategoryEdit));
const ReviewModal = dynamic(() => import("../../features/reviews/ReviewModal").then(m => m.ReviewModal));

export type Dialog =
    | "login"
    | "entry"
    | "edit-entry"
    | "account"
    | "edit-account"
    | "reconcile-account"
    | "category"
    | "edit-category"
    | "detail"
    | "review"
    | "receipt"
    | null;

export type EntryPreset = {
    date?: string;
    kind?: Transaction["kind"];
    account_id?: string;
    to_account_id?: string;
    description?: string;
    autoScan?: boolean;
    sharedFile?: File | null;
    sharedNote?: string;
};

export function AppDialogs({
    dialog,
    entryPreset,
    accountDefaultKind = "bank",
    authed,
    data,
    selectedTx,
    selectedAccount,
    selectedCategory,
    selectedReview,
    onClose,
    onOpenDialog,
    onFinishMutation,
    onRefresh,
    onConnected,
    onLogout,
    onQueueOffline,
    onRetryPending,
    onRemovePending,
    onError,
}: {
    dialog: Dialog;
    entryPreset: EntryPreset;
    accountDefaultKind?: string;
    authed: boolean;
    data: Data | null;
    selectedTx: Transaction | null;
    selectedAccount: Account | null;
    selectedCategory: Category | null;
    selectedReview: Review | null;
    onClose: () => void;
    onOpenDialog: (d: Dialog) => void;
    onFinishMutation: (msg?: string) => void;
    onRefresh: (silent?: boolean) => void;
    onConnected: (user?: AuthUser | null) => void;
    onLogout: () => Promise<void>;
    onQueueOffline?: (id: string, payload: Record<string, unknown>) => Promise<void>;
    onRetryPending?: () => Promise<void>;
    onRemovePending?: (id: string) => Promise<void>;
    onError: (msg: string) => void;
}) {
    if (!dialog) return null;

    const dialogTitles: Record<Exclude<Dialog, null>, string> = {
        login: "Koneksi Server & Akun",
        entry:
            entryPreset.kind === "transfer"
                ? "Transfer Antar Dompet"
                : entryPreset.kind === "income"
                  ? "Catat Pemasukan"
                  : "Catat Transaksi",
        "edit-entry": "Ubah Transaksi",
        account: "Tambah Dompet Baru",
        "edit-account": "Ubah / Hapus Dompet",
        "reconcile-account": "Sesuaikan Saldo Aktual (Opname)",
        category: "Buat Kategori Baru",
        "edit-category": "Ubah / Hapus Kategori",
        detail: "Detail Transaksi",
        review: "Tinjau Bukti",
        receipt: "Foto Struk (Auto-Fill)",
    };

    const modalKey =
        dialog === "receipt" || dialog === "entry"
            ? `${dialog}-${entryPreset.autoScan ? "scan" : "std"}-${entryPreset.kind || ""}-${entryPreset.date || ""}-${entryPreset.sharedFile?.name || ""}-${entryPreset.sharedNote || ""}`
            : dialog;

    return (
        <Modal
            title={dialogTitles[dialog]}
            onClose={onClose}
            wide={["entry", "edit-entry", "receipt", "review", "account", "edit-account"].includes(dialog)}
            key={modalKey}
        >
            {dialog === "login" && <LoginModal authed={authed} onLogout={onLogout} onConnected={onConnected} />}

            {data && (
                <>
                    {dialog === "entry" && (
                        <EntryForm
                            data={data}
                            initial={{
                                date: entryPreset.date,
                                kind: entryPreset.kind,
                                account_id: entryPreset.account_id,
                                to_account_id: entryPreset.to_account_id,
                                description: entryPreset.description,
                            }}
                            autoScan={Boolean(entryPreset.autoScan)}
                            initialFile={entryPreset.sharedFile}
                            onQueueOffline={authed ? onQueueOffline : undefined}
                            onSavedKeepOpen={() => onRefresh(true)}
                            onDone={() => onFinishMutation("Transaksi tersimpan.")}
                        />
                    )}

                    {dialog === "edit-entry" && selectedTx && (
                        <EntryForm
                            data={data}
                            tx={selectedTx}
                            onDeleted={() => onFinishMutation("Transaksi dihapus.")}
                            onDone={() => onFinishMutation("Perubahan transaksi disimpan.")}
                        />
                    )}

                    {dialog === "account" && (
                        <MasterForm
                            mode="account"
                            data={data}
                            defaultAccountKind={accountDefaultKind}
                            onDone={() => onFinishMutation()}
                        />
                    )}

                    {dialog === "edit-account" && selectedAccount && (
                        <MasterForm
                            mode="account"
                            data={data}
                            account={selectedAccount}
                            onDone={() => onFinishMutation()}
                        />
                    )}

                    {dialog === "reconcile-account" && selectedAccount && (
                        <ReconcileAccountModal
                            account={selectedAccount}
                            data={data}
                            onDone={msg => onFinishMutation(msg)}
                        />
                    )}

                    {dialog === "category" && (
                        <MasterForm mode="category" data={data} onDone={() => onFinishMutation()} />
                    )}

                    {dialog === "detail" && selectedTx && (
                        <TransactionDetailModal
                            doc={selectedTx}
                            data={data}
                            onEdit={() => onOpenDialog("edit-entry")}
                            onDeleted={() => onFinishMutation("Transaksi dihapus.")}
                            onRetryPending={onRetryPending}
                            onRemovePending={onRemovePending}
                            onError={onError}
                            onBillCreated={msg => onFinishMutation(msg)}
                        />
                    )}

                    {dialog === "edit-category" && selectedCategory && (
                        <CategoryEdit
                            category={selectedCategory}
                            categories={data.categories}
                            done={() => onFinishMutation()}
                        />
                    )}

                    {dialog === "receipt" && (
                        <EntryForm
                            data={data}
                            initial={{
                                date: entryPreset.date,
                                kind: "expense",
                                description: entryPreset.sharedNote,
                            }}
                            autoScan={true}
                            initialFile={entryPreset.sharedFile}
                            onQueueOffline={authed ? onQueueOffline : undefined}
                            onSavedKeepOpen={() => onRefresh(true)}
                            onDone={() => onFinishMutation("Transaksi tersimpan.")}
                        />
                    )}

                    {dialog === "review" && selectedReview && (
                        <ReviewModal
                            r={selectedReview}
                            data={data}
                            done={() => onFinishMutation("Bukti berhasil diproses.")}
                        />
                    )}
                </>
            )}
        </Modal>
    );
}
