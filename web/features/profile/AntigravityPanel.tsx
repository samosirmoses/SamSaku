"use client";
import { useEffect, useState, type FormEvent } from "react";
import { Sparkles } from "lucide-react";
import { ErrorNote, Field, FormActions, Modal } from "../../components/ui";
import { get, patch, post } from "../../lib/api";
import {
    type AiProvider,
    type AntigravityStatus,
    AntigravitySetupBox,
    type BusyAction,
} from "./AntigravitySetupBox";
import { SettingRow } from "./UserAccessPanel";

const MODEL_LABELS: Record<string, string> = {
    "gemini-4-hydrogen": "Gemini 4 Hydrogen (Paling ringan)",
    "gemini-4-carbon": "Gemini 4 Carbon (Seimbang)",
    "gemini-4-neon": "Gemini 4 Neon (Penalaran tinggi)",
};

function summaryLabel(st: AntigravityStatus | null): { text: string; active: boolean } {
    if (!st) return { text: "Atur", active: false };
    if (st.install.state === "running") return { text: "Memasang", active: false };
    if (st.effective_engine === "antigravity") return { text: "Antigravity aktif", active: true };
    if (st.effective_engine === "gemini") return { text: "Gemini API", active: true };
    if (st.installed && !st.authenticated) return { text: "Perlu masuk", active: false };
    return { text: "Belum aktif", active: false };
}

/** Panel Admin di halaman Profil untuk pasang, login, dan atur Antigravity (Gemini 4 Hydrogen) tanpa SSH. */
export function AntigravityPanel({ onToast }: { onToast: (msg: string) => void }) {
    const [open, setOpen] = useState(false);
    const [status, setStatus] = useState<AntigravityStatus | null>(null);
    const [provider, setProvider] = useState<AiProvider>("auto");
    const [model, setModel] = useState("gemini-4-hydrogen");
    const [tgFallback, setTgFallback] = useState(true);
    const [authCode, setAuthCode] = useState("");
    const [copiedUrl, setCopiedUrl] = useState(false);
    const [confirmLogout, setConfirmLogout] = useState(false);
    const [busyAction, setBusyAction] = useState<BusyAction>("");
    const [error, setError] = useState("");

    function applyStatus(next: AntigravityStatus, syncForm: boolean) {
        setStatus(next);
        if (syncForm) {
            setProvider(next.provider);
            setModel(next.model);
            setTgFallback(next.telegram_text_fallback);
        }
    }

    async function refreshStatus(syncForm = false) {
        try {
            const next = await get<AntigravityStatus>("/admin/antigravity/status");
            applyStatus(next, syncForm);
        } catch {
            // Keep prior state silently when background refresh fails.
        }
    }

    useEffect(() => {
        void refreshStatus(true);
    }, []);

    const isInstalling = status?.install.state === "running";
    const isLoginPolling = status?.login.state === "starting" || status?.login.state === "verifying";

    useEffect(() => {
        if ((!open && !isInstalling) || (!isInstalling && !isLoginPolling)) return;
        const timer = window.setInterval(() => {
            void refreshStatus(false);
        }, 2500);
        return () => window.clearInterval(timer);
    }, [open, isInstalling, isLoginPolling]);

    function handleOpen() {
        setError("");
        setConfirmLogout(false);
        setOpen(true);
        void refreshStatus(true);
    }

    function handleClose() {
        if (busyAction === "save" || busyAction === "code") return;
        setOpen(false);
        setError("");
        setConfirmLogout(false);
    }

    async function runAction(kind: BusyAction, task: () => Promise<void>, fallback: string) {
        setBusyAction(kind);
        setError("");
        try {
            await task();
        } catch (err) {
            setError(err instanceof Error ? err.message : fallback);
        } finally {
            setBusyAction("");
        }
    }

    function startInstall() {
        void runAction(
            "install",
            async () => {
                const next = await post<AntigravityStatus>("/admin/antigravity/install", {});
                applyStatus(next, false);
                onToast(
                    next.installed
                        ? "Antigravity CLI sudah siap di server."
                        : "Pemasangan Antigravity CLI dimulai.",
                );
            },
            "Gagal memulai pemasangan Antigravity.",
        );
    }

    function startLogin() {
        setAuthCode("");
        setCopiedUrl(false);
        void runAction(
            "login",
            async () => {
                const next = await post<AntigravityStatus>("/admin/antigravity/login/start", {});
                applyStatus(next, false);
            },
            "Gagal memulai proses login Google.",
        );
    }

    function submitCode(e: FormEvent) {
        e.preventDefault();
        if (!authCode.trim()) return;
        void runAction(
            "code",
            async () => {
                const next = await post<AntigravityStatus>("/admin/antigravity/login/code", {
                    code: authCode.trim(),
                });
                applyStatus(next, false);
                if (next.authenticated) {
                    setAuthCode("");
                    onToast("Akun Google berhasil ditautkan ke Antigravity.");
                } else if (next.login.message) {
                    setError(next.login.message);
                }
            },
            "Gagal memverifikasi kode otorisasi.",
        );
    }

    function cancelLogin() {
        setError("");
        void post<AntigravityStatus>("/admin/antigravity/login/cancel", {})
            .then(next => {
                applyStatus(next, false);
                setAuthCode("");
            })
            .catch(() => {});
    }

    function testConnection() {
        void runAction(
            "test",
            async () => {
                const res = await post<{ ok: boolean; model: string; latency_ms: number }>(
                    "/admin/antigravity/test",
                    {},
                );
                const sec = (res.latency_ms / 1000).toFixed(1).replace(".", ",");
                onToast(`Antigravity siap (${res.model} · ${sec} dtk).`);
            },
            "Uji koneksi Antigravity gagal.",
        );
    }

    function logoutAccount() {
        void runAction(
            "logout",
            async () => {
                const next = await post<AntigravityStatus>("/admin/antigravity/logout", {});
                applyStatus(next, false);
                setConfirmLogout(false);
                onToast("Akun Google Antigravity diputuskan.");
            },
            "Gagal memutuskan akun Antigravity.",
        );
    }

    function saveConfig(e: FormEvent) {
        e.preventDefault();
        void runAction(
            "save",
            async () => {
                const next = await patch<AntigravityStatus>("/admin/antigravity/config", {
                    provider,
                    model,
                    telegram_text_fallback: tgFallback,
                });
                applyStatus(next, true);
                onToast("Pengaturan AI disimpan.");
                setOpen(false);
            },
            "Gagal menyimpan pengaturan AI.",
        );
    }

    const badge = summaryLabel(status);
    const dirty = Boolean(
        status &&
            (provider !== status.provider ||
                model !== status.model ||
                tgFallback !== status.telegram_text_fallback),
    );
    const modelOptions = [...(status?.recommended_models?.length ? status.recommended_models : Object.keys(MODEL_LABELS))];
    if (model && !modelOptions.includes(model)) modelOptions.push(model);

    return (
        <section className="card setting-card" aria-label="AI dan pemindai struk">
            <SettingRow
                icon={<Sparkles size={17} />}
                tone="teal"
                label="Antigravity & Pemindai Struk"
                value={<span className={`setting-status${badge.active ? " is-on" : ""}`}>{badge.text}</span>}
                onClick={handleOpen}
            />

            {open && (
                <Modal
                    title="Antigravity & Pemindai Struk"
                    subtitle="Pasang, tautkan akun Google, dan atur AI pemindai struk serta teks Telegram langsung dari sini."
                    onClose={handleClose}
                >
                    <div className="form">
                        <AntigravitySetupBox
                            status={status}
                            busyAction={busyAction}
                            isInstalling={isInstalling}
                            isLoginPolling={isLoginPolling}
                            authCode={authCode}
                            copiedUrl={copiedUrl}
                            confirmLogout={confirmLogout}
                            onAuthCodeChange={setAuthCode}
                            onStartInstall={startInstall}
                            onStartLogin={startLogin}
                            onSubmitCode={submitCode}
                            onCancelLogin={cancelLogin}
                            onCopyUrl={url => {
                                void navigator.clipboard?.writeText(url);
                                setCopiedUrl(true);
                                onToast("Tautan login Google disalin.");
                            }}
                            onTest={testConnection}
                            onAskLogout={() => setConfirmLogout(true)}
                            onCancelLogout={() => setConfirmLogout(false)}
                            onConfirmLogout={logoutAccount}
                        />

                        <hr className="agy-divider" />

                        <form className="form" onSubmit={saveConfig}>
                            <Field label="Mesin AI pemindai struk">
                                <select value={provider} onChange={e => setProvider(e.target.value as AiProvider)}>
                                    <option value="auto">Otomatis (Antigravity, cadangan Gemini API)</option>
                                    <option value="antigravity">Antigravity saja</option>
                                    <option value="gemini">Gemini API saja (GEMINI_API_KEY)</option>
                                    <option value="disabled">Nonaktif</option>
                                </select>
                            </Field>

                            <Field label="Model Antigravity">
                                <select value={model} onChange={e => setModel(e.target.value)}>
                                    {modelOptions.map(id => (
                                        <option key={id} value={id}>
                                            {MODEL_LABELS[id] || id}
                                        </option>
                                    ))}
                                </select>
                            </Field>

                            <label className="agy-check">
                                <input
                                    type="checkbox"
                                    checked={tgFallback}
                                    onChange={e => setTgFallback(e.target.checked)}
                                />
                                <span className="agy-check-text">
                                    <strong>Bantu baca teks Telegram ambigu</strong>
                                    <small>
                                        Hanya dipanggil saat format teks tidak terbaca otomatis. Catatan singkat
                                        seperti “kopi 35k tunai” tetap instan tanpa AI.
                                    </small>
                                </span>
                            </label>

                            <ErrorNote message={error} reserveSpace />

                            <FormActions
                                busy={busyAction === "save"}
                                secondary={{ label: "Tutup", onClick: handleClose }}
                                primary={{
                                    label: "Simpan",
                                    type: "submit",
                                    variant: "primary",
                                    disabled: !dirty,
                                }}
                            />
                        </form>
                    </div>
                </Modal>
            )}
        </section>
    );
}
