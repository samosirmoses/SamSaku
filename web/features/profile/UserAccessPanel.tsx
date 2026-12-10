"use client";
import { useEffect, useState, type FormEvent } from "react";
import { Check, Copy, KeyRound, Plus, Send, Shield, Trash2, UserCheck, UserX } from "lucide-react";
import { ErrorNote, Field, FormActions } from "../../components/ui";
import { useRealtimeTopics } from "../../hooks/useRealtimeTopics";
import { del, get, patch, post } from "../../lib/api";
import type { AuthUser } from "../../lib/domain";

type InviteRow = {
    id: string;
    code: string;
    note: string;
    status: "active" | "used" | "expired";
    used_by_name?: string | null;
    expires_at?: string | null;
};

export function UserAccessPanel({
    user,
    demoMode,
    onUserUpdated,
    onToast,
    onLogout,
}: {
    user: AuthUser | null;
    demoMode: boolean;
    onUserUpdated: (u: AuthUser) => void;
    onToast: (msg: string) => void;
    onLogout: () => void;
}) {
    const [displayName, setDisplayName] = useState(user?.display_name || "");
    const [currentPassword, setCurrentPassword] = useState("");
    const [newPassword, setNewPassword] = useState("");
    const [tgCode, setTgCode] = useState("");
    const [invites, setInvites] = useState<InviteRow[]>([]);
    const [members, setMembers] = useState<AuthUser[]>([]);
    const [inviteNote, setInviteNote] = useState("");
    const [copiedCode, setCopiedCode] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    const isAdmin = user?.role === "admin";
    const [rtTick, setRtTick] = useState(0);
    useRealtimeTopics(["users"], () => setRtTick(v => v + 1), { enabled: !demoMode && isAdmin });

    useEffect(() => {
        // Linked from the Telegram bot on another device → the one-time code is spent.
        if (user?.has_telegram) setTgCode("");
    }, [user?.has_telegram]);

    useEffect(() => {
        setDisplayName(user?.display_name || "");
    }, [user?.display_name]);

    useEffect(() => {
        if (demoMode || !isAdmin) return;
        Promise.all([get<InviteRow[]>("/auth/invites"), get<AuthUser[]>("/auth/users")])
            .then(([inv, usrs]) => {
                setInvites(inv || []);
                setMembers(usrs || []);
            })
            .catch(() => {});
    }, [demoMode, isAdmin, rtTick]);

    async function saveProfile(e: FormEvent) {
        e.preventDefault();
        setBusy(true);
        setError("");
        try {
            const payload: Record<string, string> = { display_name: displayName.trim() };
            if (newPassword) {
                payload.current_password = currentPassword;
                payload.new_password = newPassword;
            }
            const res = await patch<{ user: AuthUser; password_changed: boolean }>("/auth/me", payload);
            if (res?.user) onUserUpdated(res.user);
            setCurrentPassword("");
            setNewPassword("");
            onToast(res?.password_changed ? "Profil & password diperbarui." : "Profil diperbarui.");
        } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal memperbarui profil.");
        } finally {
            setBusy(false);
        }
    }

    async function generateTelegramCode() {
        setBusy(true);
        setError("");
        try {
            const res = await post<{ code: string }>("/auth/telegram/link-code", {});
            setTgCode(res.code);
            onToast("Kode tautan Telegram berlaku 10 menit.");
        } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal membuat kode tautan.");
        } finally {
            setBusy(false);
        }
    }

    async function unlinkTg() {
        setBusy(true);
        try {
            const res = await del<{ user: AuthUser }>("/auth/telegram/link");
            if (res?.user) onUserUpdated(res.user);
            setTgCode("");
            onToast("Tautan Telegram dilepas.");
        } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal melepas Telegram.");
        } finally {
            setBusy(false);
        }
    }

    async function createInvite() {
        setBusy(true);
        setError("");
        try {
            const created = await post<InviteRow>("/auth/invites", { note: inviteNote.trim(), expires_days: 7 });
            setInvites(prev => [created, ...prev]);
            setInviteNote("");
            onToast(`Kode undangan ${created.code} siap dibagikan.`);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal membuat kode undangan.");
        } finally {
            setBusy(false);
        }
    }

    async function removeInvite(id: string) {
        try {
            await del(`/auth/invites/${id}`);
            setInvites(prev => prev.filter(i => i.id !== id));
            onToast("Kode undangan dihapus.");
        } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal menghapus kode undangan.");
        }
    }

    async function toggleMemberActive(target: AuthUser) {
        try {
            const updated = await patch<AuthUser>(`/auth/users/${target.id}`, { active: !target.active });
            setMembers(prev => prev.map(m => (m.id === updated.id ? updated : m)));
            onToast(`${updated.display_name} ${updated.active ? "diaktifkan" : "dinonaktifkan"}.`);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal mengubah status user.");
        }
    }

    if (demoMode) {
        return (
            <section className="card">
                <div className="section-title">
                    <div>
                        <h2>Mode Simulasi Demo</h2>
                        <small className="muted">Data demo disimpan sementara di browser Anda.</small>
                    </div>
                    <button type="button" className="btn primary sm" onClick={onLogout}>
                        Masuk ke Akun
                    </button>
                </div>
            </section>
        );
    }

    return (
        <div className="stack" style={{ gap: 18 }}>
            {!user && (
                <section className="card">
                    <div className="section-title">
                        <div>
                            <h2>Sesi Akses Server</h2>
                            <small className="muted">
                                Anda masuk melalui sesi token lama. Keluar untuk masuk atau mengaktifkan akun Email/Username.
                            </small>
                        </div>
                        <button type="button" className="btn danger-outline sm" onClick={onLogout}>
                            Keluar
                        </button>
                    </div>
                </section>
            )}

            {user && (
                <section className="card">
                    <div className="section-title">
                        <div>
                            <h2>{user.display_name}</h2>
                            <small className="muted">
                                @{user.username} · {user.email} · {user.role === "admin" ? "Admin Utama" : "Anggota"}
                            </small>
                        </div>
                        <button type="button" className="btn sm" onClick={onLogout}>
                            Keluar
                        </button>
                    </div>

                    <form className="form" onSubmit={saveProfile}>
                        <Field label="Nama tampilan">
                            <input value={displayName} onChange={e => setDisplayName(e.target.value)} required />
                        </Field>
                        <div className="two-cols">
                            <Field label="Password saat ini (opsional)">
                                <input
                                    type="password"
                                    value={currentPassword}
                                    onChange={e => setCurrentPassword(e.target.value)}
                                    placeholder="Isi jika ingin ganti password"
                                />
                            </Field>
                            <Field label="Password baru (min. 8 karakter)">
                                <input
                                    type="password"
                                    minLength={8}
                                    value={newPassword}
                                    onChange={e => setNewPassword(e.target.value)}
                                    placeholder="Biarkan kosong jika tetap"
                                />
                            </Field>
                        </div>
                        <FormActions
                            busy={busy}
                            primary={{
                                label: "Simpan Profil",
                                type: "submit",
                                icon: <KeyRound size={14} />,
                                className: "sm",
                            }}
                        />
                    </form>
                </section>
            )}

            {user && (
                <section className="card">
                    <div className="section-title">
                        <div>
                            <h2>Bot Telegram Pribadi</h2>
                            <small className="muted">
                                {user.has_telegram
                                    ? "Telegram Anda sudah tertaut ke buku kas pribadi ini."
                                    : "Tautkan akun Telegram agar catatan chat & foto struk masuk ke buku kas Anda."}
                            </small>
                        </div>
                        {user.has_telegram ? (
                            <button type="button" className="btn sm danger-outline" disabled={busy} onClick={unlinkTg}>
                                Lepas Tautan
                            </button>
                        ) : (
                            <button type="button" className="btn sm" disabled={busy} onClick={generateTelegramCode}>
                                <Send size={14} /> Buat Kode Tautan
                            </button>
                        )}
                    </div>
                    {!user.has_telegram && (
                        <div className={`tg-code-box${tgCode ? "" : " is-empty"}`} aria-hidden={!tgCode || undefined}>
                            <small className="muted">
                                {tgCode
                                    ? "Kirim pesan berikut ke Bot Telegram SamSaku Anda (berlaku 10 menit):"
                                    : "\u00a0"}
                            </small>
                            <div className="tg-code-row">
                                <code>{tgCode ? `/start ${tgCode}` : "\u00a0"}</code>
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
                </section>
            )}

            {isAdmin && (
                <section className="card">
                    <div className="section-title">
                        <div>
                            <h2>
                                <Shield size={16} style={{ verticalAlign: "-2px", marginRight: 6 }} />
                                Kelola User &amp; Kode Undangan
                            </h2>
                            <small className="muted">Bagikan kode sekali pakai agar keluarga/teman punya buku kas terpisah.</small>
                        </div>
                    </div>

                    <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
                        <input
                            type="text"
                            value={inviteNote}
                            onChange={e => setInviteNote(e.target.value)}
                            placeholder="Catatan undangan (misal: Untuk pasangan)…"
                            style={{
                                flex: 1,
                                minHeight: 42,
                                borderRadius: 12,
                                border: "1px solid var(--line)",
                                padding: "0 12px",
                                background: "var(--paper-subtle)",
                                color: "var(--ink)",
                            }}
                        />
                        <button type="button" className="btn primary sm" disabled={busy} onClick={createInvite}>
                            <Plus size={14} /> Buat Kode
                        </button>
                    </div>

                    {invites.length > 0 && (
                        <div className="flat-list" style={{ marginBottom: 16 }}>
                            {invites.map(inv => (
                                <div key={inv.id} className="flat-row" style={{ justifyContent: "space-between", padding: "10px 0" }}>
                                    <div>
                                        <strong style={{ letterSpacing: "0.04em" }}>{inv.code}</strong>
                                        <small className="muted" style={{ display: "block" }}>
                                            {inv.note || "Undangan"} ·{" "}
                                            {inv.status === "used"
                                                ? `Dipakai oleh ${inv.used_by_name || "user"}`
                                                : inv.status === "expired"
                                                  ? "Kedaluwarsa"
                                                  : "Aktif 7 hari"}
                                        </small>
                                    </div>
                                    <div className="btns">
                                        {inv.status === "active" && (
                                            <>
                                                <button
                                                    type="button"
                                                    className="btn sm"
                                                    onClick={() => {
                                                        void navigator.clipboard?.writeText(inv.code);
                                                        setCopiedCode(inv.code);
                                                        onToast(`Kode ${inv.code} disalin.`);
                                                    }}
                                                >
                                                    {copiedCode === inv.code ? <Check size={13} /> : <Copy size={13} />} Salin
                                                </button>
                                                <button
                                                    type="button"
                                                    className="icon-btn"
                                                    aria-label="Hapus kode"
                                                    onClick={() => removeInvite(inv.id)}
                                                >
                                                    <Trash2 size={15} />
                                                </button>
                                            </>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}

                    {members.length > 0 && (
                        <div className="flat-list">
                            <small className="muted" style={{ fontWeight: 600 }}>Daftar Akun Terdaftar ({members.length})</small>
                            {members.map(m => (
                                <div key={m.id} className="flat-row" style={{ justifyContent: "space-between", padding: "10px 0" }}>
                                    <div>
                                        <strong>
                                            {m.display_name} {m.role === "admin" ? "(Admin)" : ""}
                                        </strong>
                                        <small className="muted" style={{ display: "block" }}>
                                            @{m.username} · {m.email}
                                        </small>
                                    </div>
                                    {m.id !== user?.id && (
                                        <button
                                            type="button"
                                            className="btn sm"
                                            onClick={() => toggleMemberActive(m)}
                                        >
                                            {m.active ? <UserX size={13} /> : <UserCheck size={13} />}{" "}
                                            {m.active ? "Nonaktifkan" : "Aktifkan"}
                                        </button>
                                    )}
                                </div>
                            ))}
                        </div>
                    )}
                </section>
            )}

            <ErrorNote message={error} reserveSpace />
        </div>
    );
}
