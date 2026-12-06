"use client";
import { useState, type FormEvent } from "react";
import { LogIn } from "lucide-react";
import { ErrorNote, Field } from "../../components/ui";
import { loginWithCredentials } from "../../lib/api";
import type { AuthUser } from "../../lib/domain";

export function LoginModal({
    authed,
    onLogout,
    onConnected,
}: {
    authed: boolean;
    onLogout: () => void;
    onConnected: (user?: AuthUser | null) => void;
}) {
    const [identifier, setIdentifier] = useState("");
    const [password, setPassword] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    async function handleLogin(e: FormEvent) {
        e.preventDefault();
        setError("");
        setBusy(true);
        try {
            const res = await loginWithCredentials(identifier, password);
            onConnected(res.user);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Email/username atau password tidak sesuai.");
        } finally {
            setBusy(false);
        }
    }

    if (authed) {
        return (
            <div className="form">
                <p className="muted">Anda sedang terhubung dengan sesi aman SamSaku (berlaku 90 hari).</p>
                <button type="button" className="btn" onClick={onLogout}>
                    Keluar dari Akun
                </button>
            </div>
        );
    }

    return (
        <form className="form" onSubmit={handleLogin}>
            <p className="muted">Masuk dengan email atau username akun SamSaku Anda.</p>
            <Field label="Email atau Username">
                <input
                    type="text"
                    required
                    value={identifier}
                    onChange={e => setIdentifier(e.target.value)}
                    placeholder="nama@email.com atau username"
                />
            </Field>
            <Field label="Password">
                <input
                    type="password"
                    required
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="••••••••"
                />
            </Field>
            <button type="submit" disabled={busy || !identifier.trim() || !password} className="btn primary">
                <LogIn size={16} /> {busy ? "Menghubungkan…" : "Masuk"}
            </button>
            <ErrorNote message={error} />
        </form>
    );
}
