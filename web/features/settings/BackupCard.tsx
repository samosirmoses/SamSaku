"use client";
import { useState, type FormEvent } from "react";
import { Download, Eye, EyeOff, FileSpreadsheet, Loader2, Lock, ShieldCheck } from "lucide-react";
import { ErrorNote, Field } from "../../components/ui";
import { download, postDownload } from "../../lib/api";
import { today } from "../../lib/domain";
import { BackupRestoreSection } from "./BackupRestoreSection";

export function BackupCard({ demoMode, onRestored }: { demoMode: boolean; onRestored?: () => void }) {
    const [passphrase, setPassphrase] = useState("");
    const [confirmPass, setConfirmPass] = useState("");
    const [showPass, setShowPass] = useState(false);
    const [busyEnc, setBusyEnc] = useState(false);
    const [busyXlsx, setBusyXlsx] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    const passMismatch = confirmPass.length > 0 && passphrase !== confirmPass;
    const passReady = passphrase.length >= 8 && passphrase === confirmPass;

    async function downloadEncrypted(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        if (demoMode) {
            setError("Hubungkan ke server SamSaku terlebih dahulu untuk mengunduh backup terenkripsi.");
            return;
        }
        if (passphrase.length < 8) {
            setError("Passphrase enkripsi minimal 8 karakter.");
            return;
        }
        if (passphrase !== confirmPass) {
            setError("Konfirmasi passphrase tidak cocok. Periksa kembali agar arsip bisa didekripsi nanti.");
            return;
        }
        setBusyEnc(true);
        setError("");
        setSuccess("");
        try {
            const filename = `SamSaku_backup_${today()}.samsaku.enc`;
            await postDownload("/backups/encrypted", { passphrase }, filename);
            setPassphrase("");
            setConfirmPass("");
            setSuccess(
                `Snapshot terenkripsi AES-256 berhasil diunduh (${filename}). Anda dapat mengujinya di bagian Uji Dekripsi di bawah.`
            );
        } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal mengunduh snapshot terenkripsi.");
        } finally {
            setBusyEnc(false);
        }
    }

    async function downloadExcel() {
        if (demoMode) {
            setError("Hubungkan ke server SamSaku terlebih dahulu untuk mengunduh arsip Excel lengkap.");
            return;
        }
        setBusyXlsx(true);
        setError("");
        setSuccess("");
        try {
            const filename = `SamSaku_arsip_${today()}.xlsx`;
            await download("/backups/workbook", filename);
            setSuccess(`Arsip buku kas lengkap berhasil diunduh (${filename}).`);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal mengunduh arsip Excel.");
        } finally {
            setBusyXlsx(false);
        }
    }

    return (
        <section className="card">
            <div className="section-title">
                <div>
                    <h2>Backup Mandiri &amp; Pemulihan Buku Kas</h2>
                    <small className="muted">
                        Unduh, uji dekripsi, atau pulihkan cadangan terenkripsi AES-256-GCM serta arsip lengkap multi-sheet
                        Excel langsung dari browser tanpa SSH ke VPS.
                    </small>
                </div>
                <ShieldCheck size={18} />
            </div>

            <div className="two-cols">
                <form className="form" onSubmit={downloadEncrypted}>
                    <Field label="Passphrase enkripsi AES-256 (minimal 8 karakter)">
                        <div style={{ display: "flex", gap: 6 }}>
                            <input
                                type={showPass ? "text" : "password"}
                                value={passphrase}
                                onChange={e => setPassphrase(e.target.value)}
                                placeholder="Masukkan sandi cadangan Anda…"
                                minLength={8}
                                maxLength={128}
                                disabled={demoMode || busyEnc}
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
                    <Field label="Ulangi passphrase (mencegah salah ketik)">
                        <input
                            type={showPass ? "text" : "password"}
                            value={confirmPass}
                            onChange={e => setConfirmPass(e.target.value)}
                            placeholder="Ketik ulang passphrase yang sama…"
                            minLength={8}
                            maxLength={128}
                            disabled={demoMode || busyEnc}
                        />
                        {passMismatch && <small className="danger-text">Passphrase tidak sama.</small>}
                    </Field>
                    <button
                        type="submit"
                        className="btn primary"
                        disabled={demoMode || busyEnc || !passReady}
                        aria-busy={busyEnc || undefined}
                    >
                        {busyEnc ? <Loader2 size={14} className="spin-icon" aria-hidden="true" /> : <Lock size={14} />}{" "}
                        Unduh Snapshot Terenkripsi (.enc)
                    </button>
                </form>

                <div className="backup-xlsx-box">
                    <strong>Arsip Excel Lengkap (.xlsx)</strong>
                    <p className="muted" style={{ fontSize: 13, margin: "4px 0 12px" }}>
                        Berisi 9 sheet terpisah: Dompet, Kategori, Transaksi (termasuk label split), Anggaran, Tagihan
                        Rutin, Target Tabungan, Valuasi Aset, Rincian Split, dan Kamus Merchant.
                    </p>
                    <button
                        type="button"
                        className="btn"
                        disabled={demoMode || busyXlsx}
                        aria-busy={busyXlsx || undefined}
                        onClick={downloadExcel}
                    >
                        {busyXlsx ? (
                            <Loader2 size={14} className="spin-icon" aria-hidden="true" />
                        ) : (
                            <FileSpreadsheet size={14} />
                        )}{" "}
                        Unduh Arsip Buku Kas (.xlsx)
                    </button>
                </div>
            </div>

            <div className="status-feedback-slot status-slot-spaced" aria-live="polite">
                {error ? (
                    <ErrorNote message={error} />
                ) : success ? (
                    <div className="success">
                        <Download size={16} />
                        <span>{success}</span>
                    </div>
                ) : (
                    <ErrorNote message="" reserveSpace />
                )}
            </div>

            <BackupRestoreSection demoMode={demoMode} onRestored={onRestored} />
        </section>
    );
}
