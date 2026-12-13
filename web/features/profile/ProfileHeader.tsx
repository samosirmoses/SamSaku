"use client";
import { LogIn, ShieldCheck } from "lucide-react";
import type { AuthUser, Data } from "../../lib/domain";

export function initialsOf(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return (parts[0] || "SK").slice(0, 2).toUpperCase();
}

function joinedLabel(iso?: string | null): string {
    if (!iso) return "—";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "—";
    return d.toLocaleDateString("id-ID", { month: "short", year: "numeric", timeZone: "Asia/Jakarta" });
}

/**
 * Kepala halaman Profil: identitas akun (avatar inisial, nama, @username, peran), tiga angka pendukung,
 * dan pengingat bahwa buku kas ini milik akun ini sendiri (data tiap pengguna terpisah, SPEC.md §5).
 * Memakai blok terang `page-summary` supaya ikut koreografi halaman dan tidak memakai Hero pine (§1 Panduan).
 */
export function ProfileHeader({
    user,
    data,
    demoMode,
    onLogin,
}: {
    user: AuthUser | null;
    data: Data;
    demoMode: boolean;
    onLogin: () => void;
}) {
    const wallets = data.accounts.filter(a => !a.is_asset).length;
    const categories = data.categories.filter(c => !c.archived).length;
    const name = demoMode ? "Mode Demo" : user?.display_name || user?.username || "Sesi server";
    const handle = demoMode
        ? "Data contoh tersimpan sementara di browser ini"
        : user
          ? `@${user.username} · ${user.email}`
          : "Masuk lewat token lama, belum memakai akun";
    const role = demoMode ? "Simulasi" : user?.role === "admin" ? "Admin utama" : user ? "Anggota" : "Token";

    return (
        <section className="page-summary profile-id" aria-label="Identitas akun">
            <div className="profile-id-main">
                <span className="profile-id-avatar" aria-hidden="true">
                    {demoMode ? "DM" : initialsOf(name)}
                </span>
                <div className="profile-id-text">
                    <p className="profile-id-name">{name}</p>
                    <p className="profile-id-handle">{handle}</p>
                    <span className="profile-id-role">{role}</span>
                </div>
                {(demoMode || !user) && (
                    <button type="button" className="btn primary sm profile-id-action" onClick={onLogin}>
                        <LogIn size={14} /> Masuk ke akun
                    </button>
                )}
            </div>

            <dl className="ps-items profile-id-stats">
                <div className="ps-item">
                    <dt>Dompet</dt>
                    <dd>{wallets}</dd>
                </div>
                <div className="ps-item">
                    <dt>Kategori</dt>
                    <dd>{categories}</dd>
                </div>
                <div className="ps-item">
                    <dt>Bergabung</dt>
                    <dd>{demoMode ? "Demo" : joinedLabel(user?.created_at)}</dd>
                </div>
            </dl>

            {!demoMode && user && (
                <p className="profile-id-note">
                    <ShieldCheck size={15} aria-hidden="true" />
                    <span>Buku kas pribadi. Transaksi, dompet, dan pengaturan Anda terpisah dari pengguna lain.</span>
                </p>
            )}
        </section>
    );
}
