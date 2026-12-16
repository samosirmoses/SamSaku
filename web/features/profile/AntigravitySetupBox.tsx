"use client";
import { type FormEvent } from "react";
import {
    Check,
    Copy,
    Download,
    ExternalLink,
    KeyRound,
    Loader2,
    LogOut,
    RefreshCw,
} from "lucide-react";

export type AiProvider = "auto" | "antigravity" | "gemini" | "disabled";

export type AntigravityStatus = {
    installed: boolean;
    binary_path: string | null;
    authenticated: boolean;
    gemini_api_configured: boolean;
    effective_engine: "antigravity" | "gemini" | "none";
    provider: AiProvider;
    model: string;
    recommended_models: string[];
    telegram_text_fallback: boolean;
    install: {
        state: "idle" | "running" | "done" | "error";
        message: string;
        started_at: string | null;
        finished_at: string | null;
    };
    login: {
        state: "idle" | "starting" | "awaiting_code" | "verifying" | "authenticated" | "error";
        auth_url: string | null;
        message: string;
        started_at: string | null;
    };
};

export type BusyAction = "" | "install" | "login" | "code" | "test" | "logout" | "save";

function engineLabel(engine: AntigravityStatus["effective_engine"]): string {
    if (engine === "antigravity") return "Antigravity";
    if (engine === "gemini") return "Gemini API";
    return "Belum aktif";
}

export function AntigravitySetupBox({
    status,
    busyAction,
    isInstalling,
    isLoginPolling,
    authCode,
    copiedUrl,
    confirmLogout,
    onAuthCodeChange,
    onStartInstall,
    onStartLogin,
    onSubmitCode,
    onCancelLogin,
    onCopyUrl,
    onTest,
    onAskLogout,
    onCancelLogout,
    onConfirmLogout,
}: {
    status: AntigravityStatus | null;
    busyAction: BusyAction;
    isInstalling: boolean;
    isLoginPolling: boolean;
    authCode: string;
    copiedUrl: boolean;
    confirmLogout: boolean;
    onAuthCodeChange: (value: string) => void;
    onStartInstall: () => void;
    onStartLogin: () => void;
    onSubmitCode: (e: FormEvent) => void;
    onCancelLogin: () => void;
    onCopyUrl: (url: string) => void;
    onTest: () => void;
    onAskLogout: () => void;
    onCancelLogout: () => void;
    onConfirmLogout: () => void;
}) {
    const setupNote =
        status?.install.state === "running" || status?.install.state === "error"
            ? status.install.message
            : status?.login.message || "";

    return (
        <>
            <div className="agy-status-grid" aria-label="Status mesin AI">
                <div className="agy-stat">
                    <span className="agy-stat-label">Antigravity CLI</span>
                    <span className="agy-stat-value">
                        {status?.installed ? "Terpasang" : "Belum terpasang"}
                    </span>
                </div>
                <div className="agy-stat">
                    <span className="agy-stat-label">Akun Google</span>
                    <span className="agy-stat-value">
                        {status?.authenticated ? "Terhubung" : "Belum masuk"}
                    </span>
                </div>
                <div className="agy-stat">
                    <span className="agy-stat-label">Mesin aktif</span>
                    <span className="agy-stat-value">
                        {status ? engineLabel(status.effective_engine) : "—"}
                    </span>
                </div>
            </div>

            <div className="agy-setup-box">
                {!status?.installed && (
                    <>
                        <p className="muted setting-sheet-copy">
                            Pasang Antigravity CLI langsung di server tanpa perlu masuk SSH. Setelah terpasang,
                            lanjutkan menautkan akun Google.
                        </p>
                        <div className="agy-action-row">
                            <button
                                type="button"
                                className="btn primary"
                                disabled={busyAction !== "" || isInstalling}
                                aria-busy={busyAction === "install" || isInstalling || undefined}
                                onClick={onStartInstall}
                            >
                                {busyAction === "install" || isInstalling ? (
                                    <Loader2 size={14} className="spin-icon" aria-hidden="true" />
                                ) : (
                                    <Download size={14} aria-hidden="true" />
                                )}
                                Pasang Antigravity
                            </button>
                        </div>
                    </>
                )}

                {status?.installed && !status.authenticated && !status.login.auth_url && (
                    <>
                        <p className="muted setting-sheet-copy">
                            Antigravity CLI sudah terpasang. Tautkan akun Google Anda agar SamSaku bisa membaca foto
                            struk dan teks Telegram ambigu dengan Gemini 4 Hydrogen.
                        </p>
                        <div className="agy-action-row">
                            <button
                                type="button"
                                className="btn primary"
                                disabled={busyAction !== "" || isLoginPolling}
                                aria-busy={busyAction === "login" || isLoginPolling || undefined}
                                onClick={onStartLogin}
                            >
                                {busyAction === "login" || isLoginPolling ? (
                                    <Loader2 size={14} className="spin-icon" aria-hidden="true" />
                                ) : (
                                    <KeyRound size={14} aria-hidden="true" />
                                )}
                                Masuk dengan Google
                            </button>
                        </div>
                    </>
                )}

                {status?.installed && !status.authenticated && status.login.auth_url && (
                    <>
                        <ol className="setting-steps">
                            <li>Buka halaman masuk Google melalui tombol di bawah.</li>
                            <li>Login ke akun Google Anda lalu salin kode otorisasi yang ditampilkan.</li>
                            <li>Tempel kode di kolom berikut lalu ketuk Konfirmasi kode.</li>
                        </ol>
                        <div className="agy-action-row">
                            <a
                                className="btn primary sm"
                                href={status.login.auth_url}
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                <ExternalLink size={14} aria-hidden="true" /> Buka halaman Google
                            </a>
                            <button
                                type="button"
                                className="btn sm"
                                onClick={() => status.login.auth_url && onCopyUrl(status.login.auth_url)}
                            >
                                {copiedUrl ? <Check size={14} /> : <Copy size={14} />} Salin tautan
                            </button>
                        </div>
                        <form className="agy-code-row" onSubmit={onSubmitCode}>
                            <input
                                aria-label="Kode otorisasi Google"
                                type="text"
                                value={authCode}
                                onChange={e => onAuthCodeChange(e.target.value)}
                                placeholder="Tempel kode otorisasi Google di sini"
                                autoComplete="off"
                                required
                            />
                            <button
                                type="submit"
                                className="btn primary sm"
                                disabled={busyAction !== "" || !authCode.trim()}
                                aria-busy={busyAction === "code" || undefined}
                            >
                                {busyAction === "code" && (
                                    <Loader2 size={14} className="spin-icon" aria-hidden="true" />
                                )}
                                Konfirmasi kode
                            </button>
                            <button type="button" className="btn sm" onClick={onCancelLogin}>
                                Batal
                            </button>
                        </form>
                    </>
                )}

                {status?.installed && status.authenticated && (
                    <>
                        <div className="agy-action-row">
                            <button
                                type="button"
                                className="btn sm"
                                disabled={busyAction !== ""}
                                aria-busy={busyAction === "test" || undefined}
                                onClick={onTest}
                            >
                                {busyAction === "test" ? (
                                    <Loader2 size={14} className="spin-icon" aria-hidden="true" />
                                ) : (
                                    <RefreshCw size={14} aria-hidden="true" />
                                )}
                                Uji koneksi
                            </button>
                            <button
                                type="button"
                                className="btn sm danger-outline"
                                disabled={busyAction !== ""}
                                onClick={onAskLogout}
                            >
                                <LogOut size={14} aria-hidden="true" /> Putuskan akun
                            </button>
                        </div>
                        {confirmLogout && (
                            <div className="agy-confirm">
                                <span>
                                    Putuskan akun Google Antigravity? Scan struk akan berhenti memakai Antigravity
                                    sampai Anda masuk kembali.
                                </span>
                                <div className="agy-action-row">
                                    <button
                                        type="button"
                                        className="btn sm"
                                        disabled={busyAction === "logout"}
                                        onClick={onCancelLogout}
                                    >
                                        Batal
                                    </button>
                                    <button
                                        type="button"
                                        className="btn sm danger"
                                        disabled={busyAction === "logout"}
                                        aria-busy={busyAction === "logout" || undefined}
                                        onClick={onConfirmLogout}
                                    >
                                        {busyAction === "logout" && (
                                            <Loader2 size={14} className="spin-icon" aria-hidden="true" />
                                        )}
                                        Putuskan
                                    </button>
                                </div>
                            </div>
                        )}
                    </>
                )}

                <p
                    className={`agy-setup-note${setupNote ? "" : " is-empty"}`}
                    role="status"
                    aria-live="polite"
                    aria-hidden={!setupNote || undefined}
                >
                    {setupNote || "\u00a0"}
                </p>
            </div>
        </>
    );
}
