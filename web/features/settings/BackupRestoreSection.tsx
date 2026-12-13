"use client";
import { useState, type FormEvent } from "react";
import { CheckCircle2, Eye, EyeOff, RotateCcw, ShieldCheck, Upload } from "lucide-react";
import { ErrorNote, Field, FormActions, Modal } from "../../components/ui";
import { request } from "../../lib/api";

type VerifySnapshotResult = {
    valid: boolean;
    format: string;
    version: string;
    exported_at?: string | null;
    counts: Record<string, number>;
    total_records: number;
};

const RESTORE_PHRASE = "PULIHKAN DATA";

export function BackupRestoreSection({
    demoMode,
    onRestored,
}: {
    demoMode: boolean;
    onRestored?: () => void;
}) {
    const [file, setFile] = useState<File | null>(null);
    const [passphrase, setPassphrase] = useState("");
    const [showPass, setShowPass] = useState(false);
    const [busyVerify, setBusyVerify] = useState(false);
    const [busyRestore, setBusyRestore] = useState(false);
    const [verified, setVerified] = useState<VerifySnapshotResult | null>(null);
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [confirmPhrase, setConfirmPhrase] = useState("");
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    async function handleVerify(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        if (demoMode) {
            setError("Hubungkan ke server SamSaku untuk memverifikasi atau memulihkan snapshot.");
            return;
        }
        if (!file) {
            setError("Pilih file cadangan .samsaku.enc terlebih dahulu.");
            return;
        }
        if (passphrase.length < 8) {
            setError("Passphrase minimal 8 karakter.");
            return;
        }
        setBusyVerify(true);
        setError("");
        setSuccess("");
        setVerified(null);
        try {
            const form = new FormData();
            form.append("file", file);
            form.append("passphrase", passphrase);
            const res = (await request("/backups/verify", { method: "POST", body: form })) as VerifySnapshotResult;
            setVerified(res);
            setSuccess(`Dekripsi berhasil! Snapshot v${res.version} berisi ${res.total_records} baris data siap dipulihkan.`);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal memverifikasi arsip terenkripsi.");
        } finally {
            setBusyVerify(false);
        }
    }

    async function handleRestore(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        if (!file || !verified) return;
        if (confirmPhrase.trim() !== RESTORE_PHRASE) {
            setError(`Ketik tepat "${RESTORE_PHRASE}" untuk melanjutkan pemulihan.`);
            return;
        }
        setBusyRestore(true);
        setError("");
        try {
            const form = new FormData();
            form.append("file", file);
            form.append("passphrase", passphrase);
            form.append("confirmation", confirmPhrase.trim());
            const res = (await request("/backups/restore", { method: "POST", body: form })) as {
                total_records: number;
            };
            setConfirmOpen(false);
            setConfirmPhrase("");
            setPassphrase("");
            setFile(null);
            setVerified(null);
            setSuccess(`Pemulihan selesai (${res.total_records} baris dipulihkan). Memuat ulang buku kas…`);
            onRestored?.();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Pemulihan snapshot gagal. Data lama tetap utuh.");
        } finally {
            setBusyRestore(false);
        }
    }

    return (
        <div className="backup-restore-box" style={{ marginTop: "var(--space-18)", paddingTop: "var(--space-16)", borderTop: "1px solid var(--line)" }}>
            <div style={{ marginBottom: "var(--space-10)" }}>
                <strong>Uji Dekripsi &amp; Pulihkan Snapshot (.samsaku.enc)</strong>
                <p className="muted" style={{ fontSize: "var(--fs-sm)", margin: "var(--space-4) 0 0" }}>
                    Verifikasi integritas file cadangan sebelum memulihkan. Pemulihan bersifat atomik (gagal = data lama
                    utuh).
                </p>
            </div>

            <form className="form" onSubmit={handleVerify}>
                <div className="form-pair">
                    <Field label="File cadangan (.samsaku.enc)">
                        <input
                            type="file"
                            accept=".enc,.samsaku.enc,application/octet-stream"
                            disabled={demoMode || busyVerify || busyRestore}
                            onChange={e => {
                                setFile(e.target.files?.[0] || null);
                                setVerified(null);
                                setSuccess("");
                                setError("");
                            }}
                        />
                    </Field>
                    <Field label="Passphrase dekripsi">
                        <div style={{ display: "flex", gap: "var(--space-6)" }}>
                            <input
                                type={showPass ? "text" : "password"}
                                value={passphrase}
                                onChange={e => {
                                    setPassphrase(e.target.value);
                                    setVerified(null);
                                }}
                                placeholder="Passphrase file cadangan…"
                                minLength={8}
                                maxLength={128}
                                disabled={demoMode || busyVerify || busyRestore}
                            />
                            <button
                                type="button"
                                className="btn ghost"
                                aria-label={showPass ? "Sembunyikan passphrase" : "Tampilkan passphrase"}
                                onClick={() => setShowPass(v => !v)}
                            >
                                {showPass ? <EyeOff size={15} /> : <Eye size={15} />}
                            </button>
                        </div>
                    </Field>
                </div>

                <FormActions
                    secondary={
                        verified
                            ? {
                                  label: "Uji Dekripsi (Verifikasi)",
                                  type: "submit",
                                  variant: "default",
                                  icon: <ShieldCheck size={14} />,
                                  busy: busyVerify,
                                  disabled: demoMode || busyVerify || busyRestore || !file || passphrase.length < 8,
                              }
                            : null
                    }
                    primary={
                        verified
                            ? {
                                  label: "Pulihkan Buku Kas…",
                                  variant: "danger",
                                  icon: <RotateCcw size={14} />,
                                  disabled: demoMode || busyRestore,
                                  onClick: () => {
                                      setConfirmPhrase("");
                                      setError("");
                                      setConfirmOpen(true);
                                  },
                              }
                            : {
                                  label: "Uji Dekripsi (Verifikasi)",
                                  type: "submit",
                                  variant: "default",
                                  icon: <ShieldCheck size={14} />,
                                  busy: busyVerify,
                                  disabled: demoMode || busyVerify || busyRestore || !file || passphrase.length < 8,
                              }
                    }
                />
            </form>

            {verified && (
                <div className="success" style={{ marginTop: "var(--space-12)", flexDirection: "column", alignItems: "flex-start", gap: "var(--space-4)" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "var(--space-6)" }}>
                        <CheckCircle2 size={16} />
                        <strong>
                            Arsip Valid · v{verified.version}
                            {verified.exported_at ? ` · ${verified.exported_at.slice(0, 16).replace("T", " ")} UTC` : ""}
                        </strong>
                    </div>
                    <small>
                        Dompet: {verified.counts.accounts || 0} · Kategori: {verified.counts.categories || 0} · Transaksi:{" "}
                        {verified.counts.transactions || 0} · Anggaran: {verified.counts.budgets || 0} · Tagihan:{" "}
                        {verified.counts.recurring_bills || 0} · Target: {verified.counts.goals || 0} · Valuasi:{" "}
                        {verified.counts.asset_valuations || 0}
                    </small>
                </div>
            )}

            {success && !verified && (
                <div className="success" style={{ marginTop: "var(--space-12)" }}>
                    <Upload size={16} />
                    <span>{success}</span>
                </div>
            )}
            <ErrorNote message={error} />

            {confirmOpen && verified && (
                <Modal title="Konfirmasi Pemulihan Buku Kas" onClose={() => !busyRestore && setConfirmOpen(false)}>
                    <form className="form" onSubmit={handleRestore}>
                        <p>
                            Seluruh data buku kas saat ini akan <strong>diganti total</strong> dengan isi arsip cadangan (
                            {verified.counts.transactions || 0} transaksi, {verified.counts.accounts || 0} dompet). Jika
                            terjadi error di tengah proses, transaksi database dibatalkan otomatis sehingga data lama tetap
                            utuh.
                        </p>
                        <Field label={`Ketik "${RESTORE_PHRASE}" untuk melanjutkan`}>
                            <input
                                type="text"
                                value={confirmPhrase}
                                onChange={e => setConfirmPhrase(e.target.value)}
                                placeholder={RESTORE_PHRASE}
                                autoFocus
                            />
                        </Field>
                        <ErrorNote message={error} />
                        <FormActions
                            busy={busyRestore}
                            secondary={{
                                label: "Batal",
                                onClick: () => setConfirmOpen(false),
                            }}
                            primary={{
                                label: "Timpa & Pulihkan Sekarang",
                                type: "submit",
                                variant: "danger",
                                icon: <RotateCcw size={14} />,
                                disabled: confirmPhrase.trim() !== RESTORE_PHRASE,
                            }}
                        />
                    </form>
                </Modal>
            )}
        </div>
    );
}
