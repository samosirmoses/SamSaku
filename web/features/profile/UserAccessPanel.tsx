"use client";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { ChevronRight, Copy, KeyRound, Send, UserRound } from "lucide-react";
import { ErrorNote, Field, FormActions, Modal } from "../../components/ui";
import { del, patch, post } from "../../lib/api";
import type { AuthUser } from "../../lib/domain";

type Sheet = "name" | "password" | "telegram" | null;

/** Satu baris pengaturan: ikon squircle, label, nilai sekarang, chevron. Seluruh baris adalah tombol. */
export function SettingRow({
    icon,
    tone = "sage",
    label,
    value,
    onClick,
}: {
    icon: ReactNode;
    tone?: "sage" | "teal" | "brass" | "plum" | "ochre" | "terra";
    label: string;
    value?: ReactNode;
    onClick: () => void;
}) {
    return (
        <button type="button" className="setting-row" onClick={onClick}>
            <span className={`cat-squircle sm tone-${tone}`} aria-hidden="true">
                {icon}
            </span>
            <span className="setting-row-label">{label}</span>
            {value != null && <span className="setting-row-value">{value}</span>}
            <ChevronRight size={16} className="setting-row-chevron" aria-hidden="true" />
        </button>
    );
}

/** Kartu Akun di halaman Profil: nama tampilan, password, dan Bot Telegram, masing-masing dibuka di sheet. */
export function UserAccessPanel({
    user,
    onUserUpdated,
    onToast,
}: {
    user: AuthUser;
    onUserUpdated: (u: AuthUser) => void;
    onToast: (msg: string) => void;
}) {
    const [sheet, setSheet] = useState<Sheet>(null);
    const [displayName, setDisplayName] = useState(user.display_name || "");
    const [currentPassword, setCurrentPassword] = useState("");
    const [newPassword, setNewPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [tgCode, setTgCode] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        // Linked from the Telegram bot on another device → the one-time code is spent.
        if (user.has_telegram) setTgCode("");
    }, [user.has_telegram]);

    function open(next: Exclude<Sheet, null>) {
        setError("");
        setDisplayName(user.display_name || "");
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
        setSheet(next);
    }

    function close() {
        if (busy) return;
        setSheet(null);
        setError("");
    }

    async function run(task: () => Promise<void>, fallback: string) {
        setBusy(true);
        setError("");
        try {
            await task();
        } catch (err) {
            setError(err instanceof Error ? err.message : fallback);
        } finally {
            setBusy(false);
        }
    }

    function saveName(e: FormEvent) {
        e.preventDefault();
        void run(async () => {
            const res = await patch<{ user: AuthUser }>("/auth/me", { display_name: displayName.trim() });
            if (res?.user) onUserUpdated(res.user);
            setSheet(null);
            onToast("Nama tampilan diperbarui.");
        }, "Gagal memperbarui profil.");
    }

    function savePassword(e: FormEvent) {
        e.preventDefault();
        if (newPassword !== confirmPassword) {
            setError("Ulangi password baru dengan isi yang sama.");
            return;
        }
        void run(async () => {
            const res = await patch<{ user: AuthUser }>("/auth/me", {
                current_password: currentPassword,
                new_password: newPassword,
            });
            if (res?.user) onUserUpdated(res.user);
            setSheet(null);
            onToast("Password diganti. Perangkat lain perlu masuk ulang.");
        }, "Gagal mengganti password.");
    }

    function generateTelegramCode() {
        void run(async () => {
            const res = await post<{ code: string }>("/auth/telegram/link-code", {});
            setTgCode(res.code);
            onToast("Kode tautan Telegram berlaku 10 menit.");
        }, "Gagal membuat kode tautan.");
    }

    function unlinkTelegram() {
        return run(async () => {
            const res = await del<{ user: AuthUser }>("/auth/telegram/link");
            if (res?.user) onUserUpdated(res.user);
            setTgCode("");
            setSheet(null);
            onToast("Tautan Telegram dilepas.");
        }, "Gagal melepas Telegram.");
    }

    return (
        <section className="card setting-card" aria-label="Akun">
            <SettingRow
                icon={<UserRound size={17} />}
                label="Nama tampilan"
                value={user.display_name}
                onClick={() => open("name")}
            />
            <SettingRow
                icon={<KeyRound size={17} />}
                tone="brass"
                label="Password"
                value="Ganti"
                onClick={() => open("password")}
            />
            <SettingRow
                icon={<Send size={17} />}
                tone="teal"
                label="Bot Telegram"
                value={
                    <span className={`setting-status${user.has_telegram ? " is-on" : ""}`}>
                        {user.has_telegram ? "Tertaut" : "Belum tertaut"}
                    </span>
                }
                onClick={() => open("telegram")}
            />

            {sheet === "name" && (
                <Modal title="Nama tampilan" subtitle="Dipakai di sapaan Beranda dan daftar anggota." onClose={close}>
                    <form className="form" onSubmit={saveName}>
                        <Field label="Nama tampilan">
                            <input
                                value={displayName}
                                onChange={e => setDisplayName(e.target.value)}
                                maxLength={120}
                                required
                                autoFocus
                            />
                        </Field>
                        <ErrorNote message={error} reserveSpace />
                        <FormActions
                            busy={busy}
                            secondary={{ label: "Batal", onClick: close }}
                            primary={{
                                label: "Simpan",
                                type: "submit",
                                variant: "primary",
                                disabled: !displayName.trim() || displayName.trim() === user.display_name,
                            }}
                        />
                    </form>
                </Modal>
            )}

            {sheet === "password" && (
                <Modal
                    title="Ganti password"
                    subtitle="Setelah diganti, sesi di perangkat lain akan keluar otomatis."
                    onClose={close}
                >
                    <form className="form" onSubmit={savePassword}>
                        <Field label="Password saat ini">
                            <input
                                type="password"
                                autoComplete="current-password"
                                value={currentPassword}
                                onChange={e => setCurrentPassword(e.target.value)}
                                required
                                autoFocus
                            />
                        </Field>
                        <Field label="Password baru (min. 8 karakter)">
                            <input
                                type="password"
                                autoComplete="new-password"
                                minLength={8}
                                value={newPassword}
                                onChange={e => setNewPassword(e.target.value)}
                                required
                            />
                        </Field>
                        <Field label="Ulangi password baru">
                            <input
                                type="password"
                                autoComplete="new-password"
                                minLength={8}
                                value={confirmPassword}
                                onChange={e => setConfirmPassword(e.target.value)}
                                required
                            />
                        </Field>
                        <ErrorNote message={error} reserveSpace />
                        <FormActions
                            busy={busy}
                            secondary={{ label: "Batal", onClick: close }}
                            primary={{
                                label: "Ganti password",
                                type: "submit",
                                variant: "primary",
                                disabled: !currentPassword || newPassword.length < 8 || !confirmPassword,
                            }}
                        />
                    </form>
                </Modal>
            )}

            {sheet === "telegram" && (
                <Modal
                    title="Bot Telegram pribadi"
                    subtitle={
                        user.has_telegram
                            ? "Chat dan foto struk dari Telegram Anda masuk ke buku kas ini."
                            : "Catat lewat chat dan kirim foto struk dari Telegram ke buku kas Anda."
                    }
                    onClose={close}
                >
                    <div className="form">
                        {user.has_telegram ? (
                            <p className="muted setting-sheet-copy">
                                Akun Telegram Anda sudah tertaut. Melepas tautan menghentikan catatan dari Telegram;
                                transaksi yang sudah masuk tetap tersimpan.
                            </p>
                        ) : (
                            <ol className="setting-steps">
                                <li>Ketuk Buat kode tautan di bawah.</li>
                                <li>Kirim perintah yang muncul ke Bot Telegram SamSaku.</li>
                                <li>Halaman ini berubah menjadi Tertaut dengan sendirinya.</li>
                            </ol>
                        )}
                        {!user.has_telegram && (
                            <div className={`tg-code-box${tgCode ? "" : " is-empty"}`} aria-hidden={!tgCode || undefined}>
                                <small className="muted">
                                    {tgCode ? "Kirim pesan ini ke bot (berlaku 10 menit):" : " "}
                                </small>
                                <div className="tg-code-row">
                                    <code>{tgCode ? `/start ${tgCode}` : " "}</code>
                                    <button
                                        type="button"
                                        className="btn sm"
                                        tabIndex={tgCode ? undefined : -1}
                                        disabled={!tgCode}
                                        onClick={() => {
                                            void navigator.clipboard?.writeText(`/start ${tgCode}`);
                                            onToast("Perintah /start disalin.");
                                        }}
                                    >
                                        <Copy size={13} /> Salin
                                    </button>
                                </div>
                            </div>
                        )}
                        <ErrorNote message={error} reserveSpace />
                        {user.has_telegram ? (
                            <FormActions
                                busy={busy}
                                destructive={{
                                    label: "Lepas tautan",
                                    confirmMessage: "Telegram tidak akan bisa mencatat ke buku kas ini lagi.",
                                    confirmLabel: "Ya, lepas",
                                    onConfirm: unlinkTelegram,
                                }}
                                primary={{ label: "Tutup", onClick: close }}
                            />
                        ) : (
                            <FormActions
                                busy={busy}
                                secondary={{ label: "Tutup", onClick: close }}
                                primary={{
                                    label: tgCode ? "Buat kode baru" : "Buat kode tautan",
                                    variant: "primary",
                                    icon: <Send size={14} />,
                                    onClick: generateTelegramCode,
                                }}
                            />
                        )}
                    </div>
                </Modal>
            )}
        </section>
    );
}
