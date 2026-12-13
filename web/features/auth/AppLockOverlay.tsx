"use client";
import { useCallback, useEffect, useState } from "react";
import { Delete, Fingerprint, Lock, LogOut } from "lucide-react";
import type { AppLockConfig } from "../../lib/appLock";
import { getLockoutRemainingSeconds } from "../../lib/appLock";

export function AppLockOverlay({
    config,
    biometricAvailable,
    authed,
    onUnlockPin,
    onUnlockBiometric,
    onForgotLogout,
}: {
    config: AppLockConfig;
    biometricAvailable: boolean;
    authed: boolean;
    onUnlockPin: (pin: string) => Promise<{ ok: boolean; error?: string; lockoutSec?: number }>;
    onUnlockBiometric: () => Promise<boolean>;
    onForgotLogout: () => Promise<void>;
}) {
    const pinLen = config.pinLength || 4;
    const [digits, setDigits] = useState("");
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const [confirmReset, setConfirmReset] = useState(false);
    const [lockoutSec, setLockoutSec] = useState(() => getLockoutRemainingSeconds(config));

    useEffect(() => {
        setLockoutSec(getLockoutRemainingSeconds(config));
    }, [config]);

    useEffect(() => {
        if (lockoutSec <= 0) return;
        const t = setInterval(() => {
            setLockoutSec(prev => (prev <= 1 ? 0 : prev - 1));
        }, 1000);
        return () => clearInterval(t);
    }, [lockoutSec]);

    const submitPin = useCallback(
        async (nextDigits: string) => {
            if (busy || lockoutSec > 0) return;
            setBusy(true);
            setError("");
            try {
                const res = await onUnlockPin(nextDigits);
                if (!res.ok) {
                    setDigits("");
                    setError(res.error || "PIN tidak sesuai.");
                    if (res.lockoutSec) setLockoutSec(res.lockoutSec);
                }
            } finally {
                setBusy(false);
            }
        },
        [busy, lockoutSec, onUnlockPin]
    );

    const pressDigit = useCallback(
        (d: string) => {
            if (busy || lockoutSec > 0) return;
            setError("");
            setDigits(prev => {
                if (prev.length >= pinLen) return prev;
                const next = prev + d;
                if (next.length === pinLen) {
                    void submitPin(next);
                }
                return next;
            });
        },
        [busy, lockoutSec, pinLen, submitPin]
    );

    const pressBackspace = useCallback(() => {
        if (busy) return;
        setDigits(prev => prev.slice(0, -1));
    }, [busy]);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (/^\d$/.test(e.key)) {
                e.preventDefault();
                pressDigit(e.key);
            } else if (e.key === "Backspace") {
                e.preventDefault();
                pressBackspace();
            }
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [pressDigit, pressBackspace]);

    async function handleBio() {
        if (busy) return;
        setBusy(true);
        setError("");
        try {
            const ok = await onUnlockBiometric();
            if (!ok) setError("Verifikasi biometrik dibatalkan atau gagal. Gunakan PIN lokal Anda.");
        } finally {
            setBusy(false);
        }
    }

    const canBio = Boolean(config.webauthnCredentialId && biometricAvailable);
    const lockMessage =
        lockoutSec > 0 ? `Terlalu banyak percobaan salah. Tunggu ${lockoutSec} detik…` : error;

    return (
        <div className="app-lock-overlay" role="dialog" aria-modal="true" aria-label="Kunci layar SamSaku">
            <div className="app-lock-card">
                <div className="app-lock-brand">
                    <img src="/icon.svg" alt="" width="40" height="40" />
                    <span className="app-lock-badge">
                        <Lock size={13} /> Layar Terkunci
                    </span>
                </div>
                <h2>Masukkan PIN SamSaku</h2>
                <p className="muted">
                    Masukkan {pinLen} digit PIN lokal untuk membuka tampilan buku kas di perangkat ini.
                </p>

                <div className="pin-dots" aria-label={`${digits.length} dari ${pinLen} digit terisi`}>
                    {Array.from({ length: pinLen }, (_, i) => (
                        <span key={i} className={"pin-dot" + (i < digits.length ? " filled" : "")} />
                    ))}
                </div>

                <p
                    className={`danger-text app-lock-error${lockMessage ? "" : " is-empty"}`}
                    role={lockMessage ? "alert" : undefined}
                    aria-hidden={!lockMessage || undefined}
                >
                    {lockMessage || "\u00a0"}
                </p>

                <div className="pin-keypad">
                    {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map(n => (
                        <button
                            key={n}
                            type="button"
                            className="pin-key"
                            disabled={busy || lockoutSec > 0}
                            onClick={() => pressDigit(n)}
                        >
                            {n}
                        </button>
                    ))}
                    {canBio ? (
                        <button
                            type="button"
                            className="pin-key bio-key"
                            aria-label="Buka dengan biometrik perangkat"
                            disabled={busy}
                            onClick={handleBio}
                        >
                            <Fingerprint size={22} />
                        </button>
                    ) : (
                        <span />
                    )}
                    <button
                        type="button"
                        className="pin-key"
                        disabled={busy || lockoutSec > 0}
                        onClick={() => pressDigit("0")}
                    >
                        0
                    </button>
                    <button
                        type="button"
                        className="pin-key op-key"
                        aria-label="Hapus digit"
                        disabled={busy || digits.length === 0}
                        onClick={pressBackspace}
                    >
                        <Delete size={20} />
                    </button>
                </div>

                {canBio && (
                    <button type="button" className="btn primary" disabled={busy} onClick={handleBio}>
                        <Fingerprint size={16} /> Buka dengan Biometrik
                    </button>
                )}

                {!confirmReset ? (
                    <button
                        type="button"
                        className="text-btn sm"
                        style={{ margin: "var(--space-4) auto 0" }}
                        onClick={() => setConfirmReset(true)}
                    >
                        Lupa PIN?
                    </button>
                ) : (
                    <div className="danger-box" style={{ textAlign: "left" }}>
                        <strong>Reset kunci layar lokal?</strong>
                        <p className="muted" style={{ fontSize: "var(--fs-sm)" }}>
                            {authed
                                ? "Anda akan keluar dari sesi server dan kunci PIN dihapus. Data di database VPS tetap 100% aman — cukup masuk kembali dengan kredensial Anda."
                                : "Kunci PIN lokal akan dihapus agar Anda bisa mengakses mode Sandbox kembali."}
                        </p>
                        <div className="btns">
                            <button
                                type="button"
                                className="btn danger sm"
                                disabled={busy}
                                onClick={async () => {
                                    setBusy(true);
                                    await onForgotLogout();
                                    setBusy(false);
                                }}
                            >
                                <LogOut size={13} /> {authed ? "Keluar & Reset PIN" : "Reset PIN"}
                            </button>
                            <button type="button" className="btn sm" onClick={() => setConfirmReset(false)}>
                                Batal
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
