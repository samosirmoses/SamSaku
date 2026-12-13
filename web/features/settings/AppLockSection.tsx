"use client";
import { useState, type FormEvent } from "react";
import { CheckCircle2, Fingerprint, Lock, Shield, Smartphone, Unlock } from "lucide-react";
import { ErrorNote, Field, FormActions } from "../../components/ui";
import type { AppLockConfig, AutoLockMinutes } from "../../lib/appLock";

export function AppLockSection({
    config,
    biometricAvailable,
    onSetupPin,
    onDisableLock,
    onEnableBiometric,
    onDisableBiometric,
    onAutoLockChange,
    onLockNow,
}: {
    config: AppLockConfig | null;
    biometricAvailable: boolean;
    onSetupPin: (pin: string, autoLockMinutes: AutoLockMinutes) => Promise<void>;
    onDisableLock: (currentPin: string) => Promise<boolean>;
    onEnableBiometric: () => Promise<void>;
    onDisableBiometric: () => void;
    onAutoLockChange: (minutes: AutoLockMinutes) => void;
    onLockNow: () => void;
}) {
    const [pin, setPin] = useState("");
    const [confirmPin, setConfirmPin] = useState("");
    const [autoLock, setAutoLock] = useState<AutoLockMinutes>(config?.autoLockMinutes ?? 1);
    const [disablePin, setDisablePin] = useState("");
    const [showDisable, setShowDisable] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    async function handleSetup(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        setError("");
        setSuccess("");
        if (!/^\d{4}$|^\d{6}$/.test(pin)) {
            setError("PIN harus berupa tepat 4 atau 6 digit angka.");
            return;
        }
        if (pin !== confirmPin) {
            setError("Konfirmasi PIN tidak cocok.");
            return;
        }
        setBusy(true);
        try {
            await onSetupPin(pin, autoLock);
            setPin("");
            setConfirmPin("");
            setSuccess("Kunci layar PIN aktif di perangkat ini.");
        } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal mengaktifkan kunci layar.");
        } finally {
            setBusy(false);
        }
    }

    async function handleDisable(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        setError("");
        setSuccess("");
        setBusy(true);
        try {
            const ok = await onDisableLock(disablePin);
            if (!ok) {
                setError("PIN saat ini tidak sesuai.");
                return;
            }
            setDisablePin("");
            setShowDisable(false);
            setSuccess("Kunci layar lokal dinonaktifkan.");
        } finally {
            setBusy(false);
        }
    }

    async function handleToggleBio() {
        setError("");
        setSuccess("");
        if (config?.webauthnCredentialId) {
            onDisableBiometric();
            setSuccess("Unlock biometrik dinonaktifkan. PIN lokal tetap aktif.");
            return;
        }
        setBusy(true);
        try {
            await onEnableBiometric();
            setSuccess("Biometrik perangkat (Face ID / Sidik Jari) berhasil diaktifkan.");
        } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal mendaftarkan biometrik perangkat.");
        } finally {
            setBusy(false);
        }
    }

    return (
        <div className="stack">
            <section className="card">
                <div className="section-title">
                    <div>
                        <h2>Kunci Layar Perangkat (App Lock)</h2>
                        <small className="muted">
                            Melindungi tampilan saldo saat HP dipinjam. Hanya kunci akses UI lokal — tidak mengenkripsi
                            database sehingga 0% risiko kehilangan data.
                        </small>
                    </div>
                    <Shield size={18} />
                </div>

                {config?.enabled ? (
                    <div className="stack" style={{ gap: "var(--space-12)" }}>
                        <div className="paper-line">
                            <span>
                                <strong>Status Kunci Layar</strong>
                                <small>
                                    PIN {config.pinLength} digit aktif
                                    {config.webauthnCredentialId ? " · Biometrik aktif" : ""}
                                </small>
                            </span>
                            <button type="button" className="btn sm" onClick={onLockNow}>
                                <Lock size={13} /> Kunci Sekarang
                            </button>
                        </div>

                        <Field label="Kunci otomatis saat pindah aplikasi">
                            <select
                                value={config.autoLockMinutes}
                                onChange={e => onAutoLockChange(Number(e.target.value) as AutoLockMinutes)}
                            >
                                <option value={0}>Langsung saat meninggalkan aplikasi</option>
                                <option value={1}>Setelah 1 menit di latar belakang</option>
                                <option value={5}>Setelah 5 menit di latar belakang</option>
                                <option value={15}>Setelah 15 menit di latar belakang</option>
                            </select>
                        </Field>

                        <div className="paper-line">
                            <span>
                                <strong>Biometrik Perangkat (WebAuthn)</strong>
                                <small>
                                    {biometricAvailable
                                        ? "Buka kunci cepat dengan Face ID / Sidik Jari (PIN tetap jadi cadangan)."
                                        : "Membutuhkan HTTPS dan autentikator biometrik yang didukung perangkat."}
                                </small>
                            </span>
                            <button
                                type="button"
                                className={config.webauthnCredentialId ? "btn sm" : "btn primary sm"}
                                disabled={busy || (!biometricAvailable && !config.webauthnCredentialId)}
                                onClick={handleToggleBio}
                            >
                                <Fingerprint size={14} />{" "}
                                {config.webauthnCredentialId ? "Nonaktifkan" : "Aktifkan"}
                            </button>
                        </div>

                        {!showDisable ? (
                            <button
                                type="button"
                                className="btn danger-outline sm"
                                style={{ justifySelf: "start" }}
                                onClick={() => {
                                    setShowDisable(true);
                                    setError("");
                                }}
                            >
                                <Unlock size={13} /> Nonaktifkan Kunci Layar…
                            </button>
                        ) : (
                            <form className="form" onSubmit={handleDisable}>
                                <Field label="Konfirmasi PIN saat ini untuk menonaktifkan">
                                    <input
                                        type="password"
                                        inputMode="numeric"
                                        maxLength={6}
                                        value={disablePin}
                                        onChange={e => setDisablePin(e.target.value.replace(/\D/g, ""))}
                                        placeholder="Masukkan PIN saat ini…"
                                        required
                                    />
                                </Field>
                                <FormActions
                                    busy={busy}
                                    secondary={{
                                        label: "Batal",
                                        className: "sm",
                                        onClick: () => setShowDisable(false),
                                    }}
                                    primary={{
                                        label: "Konfirmasi Nonaktifkan",
                                        type: "submit",
                                        variant: "danger",
                                        className: "sm",
                                        disabled: !disablePin,
                                    }}
                                />
                            </form>
                        )}
                    </div>
                ) : (
                    <form className="form" onSubmit={handleSetup}>
                        <div className="form-pair">
                            <Field label="Buat PIN lokal (4 atau 6 digit)">
                                <input
                                    type="password"
                                    inputMode="numeric"
                                    maxLength={6}
                                    value={pin}
                                    onChange={e => setPin(e.target.value.replace(/\D/g, ""))}
                                    placeholder="••••"
                                    required
                                />
                            </Field>
                            <Field label="Ulangi PIN">
                                <input
                                    type="password"
                                    inputMode="numeric"
                                    maxLength={6}
                                    value={confirmPin}
                                    onChange={e => setConfirmPin(e.target.value.replace(/\D/g, ""))}
                                    placeholder="••••"
                                    required
                                />
                            </Field>
                        </div>
                        <Field label="Kunci otomatis saat pindah aplikasi">
                            <select
                                value={autoLock}
                                onChange={e => setAutoLock(Number(e.target.value) as AutoLockMinutes)}
                            >
                                <option value={0}>Langsung saat meninggalkan aplikasi</option>
                                <option value={1}>Setelah 1 menit di latar belakang</option>
                                <option value={5}>Setelah 5 menit di latar belakang</option>
                                <option value={15}>Setelah 15 menit di latar belakang</option>
                            </select>
                        </Field>
                        <FormActions
                            busy={busy}
                            primary={{
                                label: "Aktifkan Kunci PIN",
                                type: "submit",
                                icon: <Lock size={14} />,
                                disabled: pin.length < 4,
                            }}
                        />
                    </form>
                )}

                <div className="status-feedback-slot status-slot-spaced" aria-live="polite">
                    {error ? (
                        <ErrorNote message={error} />
                    ) : success ? (
                        <div className="success">
                            <CheckCircle2 size={16} />
                            <span>{success}</span>
                        </div>
                    ) : (
                        <ErrorNote message="" reserveSpace />
                    )}
                </div>
            </section>

            <section className="card">
                <div className="section-title">
                    <div>
                        <h2>Kompatibilitas PWA &amp; Offline</h2>
                        <small className="muted">Perbedaan kemampuan bawaan browser seluler.</small>
                    </div>
                    <Smartphone size={18} />
                </div>
                <div className="flat-list">
                    <div className="paper-line">
                        <span>
                            <strong>Mode Offline &amp; Antrean Pending</strong>
                            <small>
                                Data siklus terakhir tersimpan di IndexedDB perangkat. Transaksi manual saat offline
                                masuk antrean Pending dan otomatis terkirim saat aplikasi dibuka kembali dalam kondisi
                                online (didukung penuh di Android &amp; Safari iOS).
                            </small>
                        </span>
                    </div>
                    <div className="paper-line" style={{ borderBottom: 0 }}>
                        <span>
                            <strong>Share Bukti &amp; Safari iOS</strong>
                            <small>
                                <b>Chrome Android:</b> mendukung Share langsung dari galeri/m-banking ke SamSaku.{" "}
                                <b>Safari iOS:</b> belum mendukung Web Share Target — gunakan <b>Bot Telegram</b> atau
                                tombol <b>Foto Struk</b>, dan pasang ke <b>Layar Utama</b> agar cache tidak terhapus
                                aturan 7 hari Safari.
                            </small>
                        </span>
                    </div>
                </div>
            </section>
        </div>
    );
}
