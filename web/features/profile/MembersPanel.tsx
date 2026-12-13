"use client";
import { useEffect, useState, type FormEvent } from "react";
import { Check, Copy, Plus, Trash2, UserCheck, UserX } from "lucide-react";
import { ErrorNote } from "../../components/ui";
import { useRealtimeTopics } from "../../hooks/useRealtimeTopics";
import { del, get, patch, post } from "../../lib/api";
import type { AuthUser } from "../../lib/domain";
import { initialsOf } from "./ProfileHeader";

type InviteRow = {
    id: string;
    code: string;
    note: string;
    status: "active" | "used" | "expired";
    used_by_name?: string | null;
    expires_at?: string | null;
};

function inviteStatus(inv: InviteRow): string {
    if (inv.status === "used") return `Dipakai ${inv.used_by_name || "anggota"}`;
    if (inv.status === "expired") return "Kedaluwarsa";
    if (!inv.expires_at) return "Aktif";
    const until = new Date(inv.expires_at).toLocaleDateString("id-ID", {
        day: "numeric",
        month: "short",
        timeZone: "Asia/Jakarta",
    });
    return `Aktif sampai ${until}`;
}

/** Kartu Admin: anggota terdaftar dan kode undangan. Tiap anggota punya buku kas sendiri yang terpisah. */
export function MembersPanel({ user, onToast }: { user: AuthUser; onToast: (msg: string) => void }) {
    const [invites, setInvites] = useState<InviteRow[]>([]);
    const [members, setMembers] = useState<AuthUser[]>([]);
    const [inviteNote, setInviteNote] = useState("");
    const [copiedCode, setCopiedCode] = useState("");
    const [confirmId, setConfirmId] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [rtTick, setRtTick] = useState(0);
    useRealtimeTopics(["users"], () => setRtTick(v => v + 1));

    useEffect(() => {
        Promise.all([get<InviteRow[]>("/auth/invites"), get<AuthUser[]>("/auth/users")])
            .then(([inv, usrs]) => {
                setInvites(inv || []);
                setMembers(usrs || []);
            })
            .catch(() => {});
    }, [rtTick]);

    async function createInvite(e: FormEvent) {
        e.preventDefault();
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
            setConfirmId("");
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

    const openInvites = invites.filter(i => i.status === "active");

    return (
        <section className="card members-card" aria-label="Anggota dan undangan">
            <p className="muted members-lede">
                Setiap anggota punya buku kas sendiri. Data dan reset satu anggota tidak menyentuh anggota lain.
            </p>

            <ul className="member-list">
                {members.map(m => (
                    <li key={m.id} className={`member-row${m.active === false ? " is-off" : ""}`}>
                        <span className="member-avatar" aria-hidden="true">
                            {initialsOf(m.display_name || m.username)}
                        </span>
                        <span className="member-text">
                            <strong>
                                {m.display_name}
                                {m.id === user.id && <span className="member-you"> (Anda)</span>}
                            </strong>
                            <small>
                                {m.role === "admin" ? "Admin" : "Anggota"} · @{m.username}
                                {m.active === false ? " · Nonaktif" : ""}
                            </small>
                        </span>
                        {m.id !== user.id && (
                            <button type="button" className="btn sm" onClick={() => toggleMemberActive(m)}>
                                {m.active === false ? <UserCheck size={13} /> : <UserX size={13} />}
                                {m.active === false ? "Aktifkan" : "Nonaktifkan"}
                            </button>
                        )}
                    </li>
                ))}
            </ul>

            <form className="invite-form" onSubmit={createInvite}>
                <input
                    aria-label="Catatan undangan"
                    type="text"
                    value={inviteNote}
                    maxLength={120}
                    onChange={e => setInviteNote(e.target.value)}
                    placeholder="Catatan, misal: pasangan"
                />
                <button type="submit" className="btn primary sm" disabled={busy} aria-busy={busy || undefined}>
                    <Plus size={14} /> Buat kode
                </button>
            </form>

            {openInvites.length > 0 && (
                <ul className="invite-list" aria-label="Kode undangan aktif">
                    {openInvites.map(inv => (
                        <li key={inv.id} className="invite-row">
                            {confirmId === inv.id ? (
                                <div className="invite-confirm">
                                    <span>Hapus kode {inv.code}? Kode ini tidak bisa dipakai lagi.</span>
                                    <span className="btns">
                                        <button type="button" className="btn sm" onClick={() => setConfirmId("")}>
                                            Batal
                                        </button>
                                        <button type="button" className="btn sm danger" onClick={() => removeInvite(inv.id)}>
                                            Hapus
                                        </button>
                                    </span>
                                </div>
                            ) : (
                                <>
                                    <span className="invite-text">
                                        <code className="invite-code">{inv.code}</code>
                                        <small>
                                            {inv.note || "Undangan"} · {inviteStatus(inv)}
                                        </small>
                                    </span>
                                    <span className="btns">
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
                                            aria-label={`Hapus kode ${inv.code}`}
                                            onClick={() => setConfirmId(inv.id)}
                                        >
                                            <Trash2 size={15} />
                                        </button>
                                    </span>
                                </>
                            )}
                        </li>
                    ))}
                </ul>
            )}

            <ErrorNote message={error} reserveSpace />
        </section>
    );
}
