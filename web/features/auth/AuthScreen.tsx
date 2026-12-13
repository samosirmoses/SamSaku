"use client";
import { useState, type FormEvent } from "react";
import { KeyRound, Loader2, LogIn, ShieldCheck, UserPlus } from "lucide-react";
import { ErrorNote, Field, SegInk } from "../../components/ui";
import { GuillocheRosette } from "../../components/ui/Guilloche";
import {
    loginWithCredentials,
    registerWithInviteCode,
    setupAdminAccount,
} from "../../lib/api";
import type { AuthUser } from "../../lib/domain";

type AuthTab = "login" | "register" | "setup";

export function AuthScreen({
    needsSetup,
    onAuthenticated,
    onEnterDemo,
}: {
    needsSetup: boolean;
    onAuthenticated: (user: AuthUser | null) => void;
    onEnterDemo: () => void;
}) {
    const [tab, setTab] = useState<AuthTab>(needsSetup ? "setup" : "login");
    const [identifier, setIdentifier] = useState("");
    const [password, setPassword] = useState("");
    const [displayName, setDisplayName] = useState("");
    const [email, setEmail] = useState("");
    const [username, setUsername] = useState("");
    const [inviteCode, setInviteCode] = useState("");
    const [setupToken, setSetupToken] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    async function handleSubmit(e: FormEvent) {
        e.preventDefault();
        setError("");
        setBusy(true);
        try {
            if (tab === "setup") {
                const res = await setupAdminAccount({
                    display_name: displayName,
                    email,
                    username,
                    password,
                    setup_token: setupToken,
                });
                onAuthenticated(res.user);
            } else if (tab === "register") {
                const res = await registerWithInviteCode({
                    invite_code: inviteCode,
                    display_name: displayName,
                    email,
                    username,
                    password,
                });
                onAuthenticated(res.user);
            } else {
                const res = await loginWithCredentials(identifier, password);
                onAuthenticated(res.user);
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : "Proses autentikasi gagal.");
        } finally {
            setBusy(false);
        }
    }

    return (
        <div className="auth-screen-shell">
            <svg className="auth-guilloche" viewBox="0 0 120 120" aria-hidden="true">
                <GuillocheRosette id="auth-rosette" />
            </svg>
            <div className="auth-screen-card">
                <div className="auth-brand-head">
                    <img src="/icon.svg" alt="SamSaku" />
                    <h1>SamSaku</h1>
                    <p>
                        {tab === "setup"
                            ? "Aktivasi 1x akun Admin utama. Seluruh data buku kas lama Anda akan otomatis terikat ke akun ini."
                            : tab === "register"
                              ? "Buat buku kas pribadi baru menggunakan kode undangan dari Admin."
                              : "Catatan keuangan pribadi yang tenang, jujur, dan selalu sinkron."}
                    </p>
                </div>

                {!needsSetup && (
                    <div className="entry-v4-segments is-glide" role="tablist" aria-label="Mode masuk">
                        <button
                            type="button"
                            role="tab"
                            aria-selected={tab === "login"}
                            className={tab === "login" ? "active" : ""}
                            onClick={() => {
                                setTab("login");
                                setError("");
                            }}
                        >
                            {tab === "login" && <SegInk id="auth-tab" />}
                            Masuk
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={tab === "register"}
                            className={tab === "register" ? "active" : ""}
                            onClick={() => {
                                setTab("register");
                                setError("");
                            }}
                        >
                            {tab === "register" && <SegInk id="auth-tab" />}
                            Kode Undangan
                        </button>
                    </div>
                )}

                <form className="form" onSubmit={handleSubmit}>
                    {tab === "login" && (
                        <>
                            <Field label="Email atau Username">
                                <input
                                    type="text"
                                    required
                                    autoComplete="username"
                                    value={identifier}
                                    onChange={e => setIdentifier(e.target.value)}
                                    placeholder="nama@email.com atau username"
                                />
                            </Field>
                            <Field label="Password">
                                <input
                                    type="password"
                                    required
                                    autoComplete="current-password"
                                    value={password}
                                    onChange={e => setPassword(e.target.value)}
                                    placeholder="••••••••"
                                />
                            </Field>
                            <button
                                type="submit"
                                disabled={busy}
                                aria-busy={busy || undefined}
                                className="btn primary"
                                style={{ minHeight: 46 }}
                            >
                                {busy ? <Loader2 size={16} className="spin-icon" aria-hidden="true" /> : <LogIn size={16} />}{" "}
                                Masuk ke SamSaku
                            </button>
                            <small className="muted" style={{ textAlign: "center" }}>
                                Sesi login otomatis aktif 90 hari menggunakan cookie terenkripsi.
                            </small>
                        </>
                    )}

                    {tab === "register" && (
                        <>
                            <Field label="Kode Undangan">
                                <input
                                    type="text"
                                    required
                                    value={inviteCode}
                                    onChange={e => setInviteCode(e.target.value.toUpperCase())}
                                    placeholder="SAKU-XXXX-XXXX"
                                />
                            </Field>
                            <Field label="Nama Panggilan">
                                <input
                                    type="text"
                                    required
                                    value={displayName}
                                    onChange={e => setDisplayName(e.target.value)}
                                    placeholder="Contoh: Sari"
                                />
                            </Field>
                            <Field label="Email">
                                <input
                                    type="email"
                                    required
                                    value={email}
                                    onChange={e => setEmail(e.target.value)}
                                    placeholder="sari@email.com"
                                />
                            </Field>
                            <Field label="Username">
                                <input
                                    type="text"
                                    required
                                    value={username}
                                    onChange={e => setUsername(e.target.value.toLowerCase())}
                                    placeholder="sari"
                                />
                            </Field>
                            <Field label="Password Baru (min. 8 karakter)">
                                <input
                                    type="password"
                                    required
                                    minLength={8}
                                    autoComplete="new-password"
                                    value={password}
                                    onChange={e => setPassword(e.target.value)}
                                    placeholder="Minimal 8 karakter"
                                />
                            </Field>
                            <button
                                type="submit"
                                disabled={busy}
                                aria-busy={busy || undefined}
                                className="btn primary"
                                style={{ minHeight: 46 }}
                            >
                                {busy ? <Loader2 size={16} className="spin-icon" aria-hidden="true" /> : <UserPlus size={16} />}{" "}
                                Buat Akun Pribadi
                            </button>
                        </>
                    )}

                    {tab === "setup" && (
                        <>
                            <Field label="Nama Pemilik">
                                <input
                                    type="text"
                                    required
                                    value={displayName}
                                    onChange={e => setDisplayName(e.target.value)}
                                    placeholder="Nama Anda"
                                />
                            </Field>
                            <Field label="Email Admin">
                                <input
                                    type="email"
                                    required
                                    value={email}
                                    onChange={e => setEmail(e.target.value)}
                                    placeholder="nama@email.com"
                                />
                            </Field>
                            <Field label="Username">
                                <input
                                    type="text"
                                    required
                                    value={username}
                                    onChange={e => setUsername(e.target.value.toLowerCase())}
                                    placeholder="username"
                                />
                            </Field>
                            <Field label="Password Baru (min. 8 karakter)">
                                <input
                                    type="password"
                                    required
                                    minLength={8}
                                    autoComplete="new-password"
                                    value={password}
                                    onChange={e => setPassword(e.target.value)}
                                    placeholder="Minimal 8 karakter"
                                />
                            </Field>
                            <Field label="Token Server (1x verifikasi SAMSAKU_DEV_TOKEN)">
                                <input
                                    type="password"
                                    required
                                    value={setupToken}
                                    onChange={e => setSetupToken(e.target.value)}
                                    placeholder="Token server untuk mengklaim data lama"
                                />
                            </Field>
                            <button
                                type="submit"
                                disabled={busy}
                                aria-busy={busy || undefined}
                                className="btn primary"
                                style={{ minHeight: 46 }}
                            >
                                {busy ? <Loader2 size={16} className="spin-icon" aria-hidden="true" /> : <ShieldCheck size={16} />}{" "}
                                Aktifkan Akun Admin
                            </button>
                        </>
                    )}

                    <ErrorNote message={error} reserveSpace />
                </form>

                <div style={{ textAlign: "center", borderTop: "1px solid var(--line)", paddingTop: "var(--space-10)" }}>
                    <button type="button" className="auth-demo-link" onClick={onEnterDemo}>
                        <KeyRound size={13} style={{ verticalAlign: "-2px", marginRight: "var(--space-4)" }} />
                        Lihat Simulasi Demo Tanpa Akun
                    </button>
                </div>
            </div>
        </div>
    );
}
