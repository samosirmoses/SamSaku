"use client";
import { useState, type FormEvent } from "react";
import { AlertTriangle, CheckCircle2, RotateCcw, ShieldCheck, Trash2 } from "lucide-react";
import { ErrorNote, Field, FormActions, Modal } from "../../components/ui";
import { post } from "../../lib/api";
import type { Data } from "../../lib/domain";
import { clearBootstrapSnapshots } from "../../lib/offlineDb";

type ResetMode = "partial" | "wipe";

interface ResetResult {
    mode: ResetMode;
    deleted: Record<string, number>;
    zeroed_accounts: number;
}

export function DangerZone({
    data,
    ownerLabel,
    onDone,
}: {
    data: Data;
    /** `@username` akun yang sedang masuk. Reset di server selalu disaring per akun (`owner_id`). */
    ownerLabel?: string;
    onDone: (nextStartDay?: number) => void;
}) {
    const [resetTransactions, setResetTransactions] = useState(true);
    const [clearEvidence, setClearEvidence] = useState(false);
    const [zeroOpeningBalances, setZeroOpeningBalances] = useState(false);
    const [clearBudgets, setClearBudgets] = useState(false);

    const [modalMode, setModalMode] = useState<ResetMode | null>(null);
    const [confirmText, setConfirmText] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [successMsg, setSuccessMsg] = useState("");

    const hasPartialSelection =
        resetTransactions || clearEvidence || zeroOpeningBalances || clearBudgets;

    const expectedPhrase = modalMode === "wipe" ? "WIPE SEMUA" : "RESET";
    const phraseMatches = confirmText.trim().toUpperCase() === expectedPhrase;

    function openModal(mode: ResetMode) {
        setModalMode(mode);
        setConfirmText("");
        setError("");
    }

    function closeModal() {
        if (busy) return;
        setModalMode(null);
        setConfirmText("");
        setError("");
    }

    async function handleExecute(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        if (!modalMode || !phraseMatches) return;
        setBusy(true);
        setError("");
        setSuccessMsg("");
        try {
            const res = await post<ResetResult>("/data/reset", {
                mode: modalMode,
                confirm: confirmText.trim(),
                reset_transactions: modalMode === "partial" ? resetTransactions : false,
                clear_evidence: modalMode === "partial" ? clearEvidence : false,
                zero_opening_balances: modalMode === "partial" ? zeroOpeningBalances : false,
                clear_budgets: modalMode === "partial" ? clearBudgets : false,
            });
            setModalMode(null);
            setConfirmText("");
            await clearBootstrapSnapshots();
            if (res.mode === "wipe") {
                setSuccessMsg("Seluruh data berhasil dihapus. Aplikasi kembali ke kondisi kosong.");
                onDone(1);
            } else {
                const parts: string[] = [];
                if (resetTransactions) parts.push(`${res.deleted.transactions ?? 0} transaksi`);
                if (clearEvidence) parts.push(`${res.deleted.evidence ?? 0} bukti`);
                if (zeroOpeningBalances) parts.push(`${res.zeroed_accounts ?? 0} saldo awal dompet di-nol-kan`);
                if (clearBudgets) parts.push(`${res.deleted.budgets ?? 0} anggaran`);
                setSuccessMsg(`Reset selesai: ${parts.join(", ")}.`);
                onDone();
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal menjalankan reset data.");
        } finally {
            setBusy(false);
        }
    }

    const totalAccounts = data.accounts.length;
    const totalCategories = data.categories.length;
    const totalBudgets = data.budgets?.length ?? 0;
    const totalReviews = data.reviews?.length ?? 0;

    return (
        <section className="card" style={{ borderColor: "var(--expense-fg)" }}>
            <div className="section-title">
                <h2 style={{ color: "var(--expense-fg)" }}>Zona Bahaya (Reset &amp; Hapus Data)</h2>
                <AlertTriangle size={18} style={{ color: "var(--expense-fg)" }} />
            </div>

            <div
                className={`success danger-status-slot${successMsg ? "" : " is-empty"}`}
                aria-live="polite"
                aria-hidden={!successMsg || undefined}
            >
                <CheckCircle2 size={17} />
                <span>{successMsg || "\u00a0"}</span>
            </div>

            <p className="danger-scope">
                <ShieldCheck size={15} aria-hidden="true" />
                <span>
                    Hanya buku kas {ownerLabel ? <b>{ownerLabel}</b> : "akun ini"} yang terhapus. Data pengguna lain
                    di server yang sama tidak tersentuh.
                </span>
            </p>

            <p className="muted" style={{ fontSize: "var(--fs-sm)", marginBottom: "var(--space-12)" }}>
                Pilih data yang ingin direset secara selektif tanpa menghapus master dompet &amp; kategori, atau hapus
                seluruh data untuk memulai benar-benar dari nol. Tindakan ini bersifat permanen.
            </p>

            <div className="stack" style={{ gap: "var(--space-8)", marginBottom: "var(--space-14)" }}>
                <label className="paper-line" style={{ cursor: "pointer", gap: "var(--space-10)" }}>
                    <span style={{ display: "flex", alignItems: "center", gap: "var(--space-8)" }}>
                        <input
                            type="checkbox"
                            checked={resetTransactions}
                            onChange={e => setResetTransactions(e.target.checked)}
                        />
                        <span>Transaksi &amp; mutasi saldo (termasuk cadangan)</span>
                    </span>
                </label>
                <label className="paper-line" style={{ cursor: "pointer", gap: "var(--space-10)" }}>
                    <span style={{ display: "flex", alignItems: "center", gap: "var(--space-8)" }}>
                        <input
                            type="checkbox"
                            checked={clearEvidence}
                            onChange={e => setClearEvidence(e.target.checked)}
                        />
                        <span>Antrean bukti/review ({totalReviews}) &amp; riwayat impor</span>
                    </span>
                </label>
                <label className="paper-line" style={{ cursor: "pointer", gap: "var(--space-10)" }}>
                    <span style={{ display: "flex", alignItems: "center", gap: "var(--space-8)" }}>
                        <input
                            type="checkbox"
                            checked={zeroOpeningBalances}
                            onChange={e => setZeroOpeningBalances(e.target.checked)}
                        />
                        <span>Nol-kan saldo awal dompet ({totalAccounts} dompet → Rp0)</span>
                    </span>
                </label>
                <label className="paper-line" style={{ cursor: "pointer", gap: "var(--space-10)" }}>
                    <span style={{ display: "flex", alignItems: "center", gap: "var(--space-8)" }}>
                        <input
                            type="checkbox"
                            checked={clearBudgets}
                            onChange={e => setClearBudgets(e.target.checked)}
                        />
                        <span>Anggaran bulanan ({totalBudgets})</span>
                    </span>
                </label>
            </div>

            <FormActions
                secondary={{
                    label: "Reset data terpilih…",
                    icon: <RotateCcw size={15} />,
                    disabled: !hasPartialSelection,
                    onClick: () => openModal("partial"),
                }}
                primary={{
                    label: "Wipe semua data…",
                    variant: "danger",
                    icon: <Trash2 size={15} />,
                    onClick: () => openModal("wipe"),
                }}
            />

            {modalMode && (
                <Modal
                    title={modalMode === "wipe" ? "Konfirmasi Wipe Semua Data" : "Konfirmasi Reset Data"}
                    onClose={closeModal}
                >
                    <form className="form" onSubmit={handleExecute}>
                        <p style={{ fontSize: "var(--fs-sm)" }}>
                            {modalMode === "wipe" ? (
                                <>
                                    Tindakan ini akan <b>menghapus permanen seluruh data</b>{" "}
                                    {ownerLabel ? <>milik {ownerLabel}</> : "Anda"}: semua transaksi,{" "}
                                    <b>{totalAccounts} dompet</b>, <b>{totalCategories} kategori</b>,{" "}
                                    <b>{totalBudgets} anggaran</b>, <b>{totalReviews} antrean bukti</b>, merchant,
                                    skema, target, dan mengembalikan pengaturan ke default. Akun dan data
                                    pengguna lain tetap utuh.
                                </>
                            ) : (
                                <>
                                    Tindakan ini permanen untuk item yang Anda pilih, hanya di buku kas{" "}
                                    {ownerLabel || "akun ini"}:
                                </>
                            )}
                        </p>

                        {modalMode === "partial" && (
                            <ul style={{ margin: "var(--space-4) 0 var(--space-8) var(--space-18)", fontSize: "var(--fs-sm)", lineHeight: 1.6 }}>
                                {resetTransactions && <li>Seluruh riwayat transaksi, mutasi saldo, &amp; cadangan</li>}
                                {clearEvidence && (
                                    <li>Antrean bukti/review ({totalReviews}) &amp; riwayat impor Excel/struk</li>
                                )}
                                {zeroOpeningBalances && (
                                    <li>Saldo awal seluruh dompet ({totalAccounts} dompet) menjadi Rp0</li>
                                )}
                                {clearBudgets && <li>Seluruh anggaran bulanan ({totalBudgets})</li>}
                            </ul>
                        )}

                        <Field label={`Ketik "${expectedPhrase}" untuk konfirmasi`}>
                            <input
                                type="text"
                                value={confirmText}
                                onChange={e => setConfirmText(e.target.value)}
                                placeholder={expectedPhrase}
                                autoComplete="off"
                                autoFocus
                            />
                        </Field>

                        <ErrorNote message={error} reserveSpace />

                        <FormActions
                            busy={busy}
                            secondary={{ label: "Batal", onClick: closeModal }}
                            primary={{
                                label: modalMode === "wipe" ? "Wipe Semua Data" : "Jalankan Reset",
                                type: "submit",
                                variant: "danger",
                                disabled: !phraseMatches,
                            }}
                        />
                    </form>
                </Modal>
            )}
        </section>
    );
}
