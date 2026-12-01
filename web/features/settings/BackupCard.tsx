"use client";
import { useState, type FormEvent } from "react";
import { Download, FileSpreadsheet, Lock, ShieldCheck } from "lucide-react";
import { ErrorNote, Field } from "../../components/ui";
import { download, postDownload } from "../../lib/api";
import { today } from "../../lib/domain";

export function BackupCard({ demoMode }: { demoMode: boolean }) {
    const [passphrase, setPassphrase] = useState("");
    const [busyEnc, setBusyEnc] = useState(false);
    const [busyXlsx, setBusyXlsx] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    async function downloadEncrypted(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        if (demoMode) {
            setError("Hubungkan ke server SamSaku terlebih dahulu untuk mengunduh backup terenkripsi.");
            return;
        }
        if (passphrase.trim().length < 8) {
            setError("Passphrase enkripsi minimal 8 karakter.");
            return;
        }
        setBusyEnc(true);
        setError("");
        setSuccess("");
        try {
            const filename = `SamSaku_backup_${today()}.samsaku.enc`;
            await postDownload("/backups/encrypted", { passphrase: passphrase.trim() }, filename);
            setPassphrase("");
            setSuccess(`Snapshot terenkripsi AES-256 berhasil diunduh (${filename}). Simpan passphrase di tempat aman.`);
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
                    <h2>Backup Mandiri &amp; Arsip Buku Kas</h2>
                    <small className="muted">
                        Unduh cadangan terenkripsi AES-256-GCM atau arsip lengkap multi-sheet Excel langsung dari
                        browser tanpa SSH ke VPS.
                    </small>
                </div>
                <ShieldCheck size={18} />
            </div>

            <div className="two-cols">
                <form className="form" onSubmit={downloadEncrypted}>
                    <Field label="Passphrase enkripsi AES-256 (minimal 8 karakter)">
                        <input
                            type="password"
                            value={passphrase}
                            onChange={e => setPassphrase(e.target.value)}
                            placeholder="Masukkan sandi cadangan Anda…"
                            minLength={8}
                            maxLength={128}
                            disabled={demoMode || busyEnc}
                        />
                    </Field>
                    <button type="submit" className="btn primary" disabled={demoMode || busyEnc || passphrase.length < 8}>
                        <Lock size={14} /> {busyEnc ? "Mengenkripsi…" : "Unduh Snapshot Terenkripsi (.enc)"}
                    </button>
                </form>

                <div className="backup-xlsx-box">
                    <strong>Arsip Excel Lengkap (.xlsx)</strong>
                    <p className="muted" style={{ fontSize: 13, margin: "4px 0 12px" }}>
                        Berisi 7 sheet terpisah: Dompet, Kategori, Transaksi, Anggaran, Tagihan Rutin, Target Tabungan,
                        dan Valuasi Aset.
                    </p>
                    <button type="button" className="btn" disabled={demoMode || busyXlsx} onClick={downloadExcel}>
                        <FileSpreadsheet size={14} />{" "}
                        {busyXlsx ? "Menyiapkan arsip…" : "Unduh Arsip Buku Kas (.xlsx)"}
                    </button>
                </div>
            </div>

            {success && (
                <div className="success" style={{ marginTop: 12 }}>
                    <Download size={16} />
                    <span>{success}</span>
                </div>
            )}
            <ErrorNote message={error} />
        </section>
    );
}
