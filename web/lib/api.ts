import type { SupabaseClient } from "@supabase/supabase-js";
import type { AuthUser } from "./domain";
import { CLIENT_ID } from "./realtimeBus";
import {
    clearOfflineStore,
    getAuthOfflineUserId,
    hasAuthOfflineHint,
    loadBootstrapSnapshot,
    setAuthOfflineHint,
    setAuthOfflineUserId,
} from "./offlineDb";

export type SessionInfo = {
    authenticated: boolean;
    needsSetup: boolean;
    user: AuthUser | null;
};

export class NetworkOfflineError extends Error {
    constructor(message = "API tidak terjangkau. Periksa koneksi dan alamat server SamSaku.") {
        super(message);
        this.name = "NetworkOfflineError";
    }
}

export class ApiHttpError extends Error {
    readonly status: number;
    constructor(status: number, message: string) {
        super(message);
        this.name = "ApiHttpError";
        this.status = status;
    }
}

export function isNetworkOfflineError(err: unknown): boolean {
    return err instanceof NetworkOfflineError || (err instanceof Error && err.name === "NetworkOfflineError");
}

export const endpoint = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/v1").replace(/\/$/, "");
let sb: SupabaseClient | null = null;
let sbPromise: Promise<SupabaseClient | null> | null = null;
let cookieSessionActive = false;

export function hasSupabaseConfig(): boolean {
    return !!(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

/** Lazily import @supabase/supabase-js ONLY when Supabase env vars are configured (saves ~246 KB on self-hosted VPS). */
export async function supabase(): Promise<SupabaseClient | null> {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) return null;
    if (sb) return sb;
    if (!sbPromise) {
        sbPromise = import("@supabase/supabase-js").then(({ createClient }) => {
            sb = createClient(url, key, { auth: { flowType: "pkce" } });
            return sb;
        });
    }
    return sbPromise;
}

export const isLoopback = (s: string) => ["127.0.0.1", "localhost", "[::1]"].includes(s);

export function allowDev(): boolean {
    return typeof window !== "undefined";
}

export function getSavedToken(): string {
    if (typeof window === "undefined") return "";
    return sessionStorage.getItem("samsaku-dev") || localStorage.getItem("samsaku-dev") || "";
}

export function setSavedToken(token: string): void {
    if (typeof window === "undefined") return;
    if (token) {
        sessionStorage.setItem("samsaku-dev", token);
    } else {
        sessionStorage.removeItem("samsaku-dev");
        localStorage.removeItem("samsaku-dev");
    }
}

export function isCookieSessionActive(): boolean {
    return cookieSessionActive;
}

export function setCookieSessionActive(active: boolean): void {
    cookieSessionActive = active;
}

/** Check HttpOnly session cookie with server; isolates IndexedDB cache per user_id on shared devices. */
export async function fetchSessionInfo(): Promise<SessionInfo> {
    if (typeof window === "undefined") return { authenticated: false, needsSetup: false, user: null };
    let networkFailed = false;
    try {
        const res = await fetch(endpoint + "/auth/session", {
            credentials: "include",
            cache: "no-store",
        });
        if (res.ok) {
            const body = await res.json();
            const needsSetup = Boolean(body?.needs_setup);
            const user = (body?.user || null) as AuthUser | null;
            if (body?.authenticated) {
                const prevUid = getAuthOfflineUserId();
                if (user?.id && prevUid && prevUid !== user.id) {
                    await clearOfflineStore();
                }
                if (user?.id) setAuthOfflineUserId(user.id);
                cookieSessionActive = true;
                setSavedToken("");
                setAuthOfflineHint(true);
                return { authenticated: true, needsSetup, user };
            }
            const legacy = getSavedToken();
            if (legacy && !needsSetup) {
                try {
                    const ok = await loginWithServerToken(legacy);
                    if (ok) return { authenticated: true, needsSetup: false, user: null };
                } catch {
                    setSavedToken("");
                }
            }
            await clearOfflineStore();
            setAuthOfflineUserId(null);
            cookieSessionActive = false;
            return { authenticated: false, needsSetup, user: null };
        }
    } catch {
        networkFailed = true;
    }

    if (networkFailed && hasAuthOfflineHint()) {
        const cached = await loadBootstrapSnapshot();
        if (cached) {
            cookieSessionActive = true;
            return { authenticated: true, needsSetup: false, user: null };
        }
    }
    cookieSessionActive = false;
    return { authenticated: false, needsSetup: false, user: null };
}

export async function checkServerSession(): Promise<boolean> {
    const info = await fetchSessionInfo();
    return info.authenticated;
}

async function postAuthJson(path: string, payload: Record<string, unknown>, fallbackErr: string): Promise<SessionInfo> {
    let res: Response;
    try {
        res = await fetch(endpoint + path, {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
            cache: "no-store",
        });
    } catch {
        throw new Error("Server SamSaku tidak terjangkau. Periksa koneksi Anda.");
    }
    if (!res.ok) {
        let msg = fallbackErr;
        try {
            const body = await res.json();
            if (typeof body.detail === "string") msg = body.detail;
            else if (Array.isArray(body.detail) && body.detail[0]?.msg) msg = String(body.detail[0].msg);
        } catch {}
        throw new Error(msg);
    }
    const body = await res.json();
    const user = (body?.user || null) as AuthUser | null;
    const prevUid = getAuthOfflineUserId();
    if (user?.id && prevUid && prevUid !== user.id) {
        await clearOfflineStore();
    }
    if (user?.id) setAuthOfflineUserId(user.id);
    cookieSessionActive = true;
    setSavedToken("");
    setAuthOfflineHint(true);
    return { authenticated: true, needsSetup: false, user };
}

export function setupAdminAccount(payload: {
    display_name: string;
    email: string;
    username: string;
    password: string;
    setup_token: string;
}): Promise<SessionInfo> {
    return postAuthJson("/auth/setup-admin", payload, "Gagal mengaktifkan akun Admin.");
}

export function loginWithCredentials(identifier: string, password: string): Promise<SessionInfo> {
    return postAuthJson("/auth/login", { identifier: identifier.trim(), password }, "Email/username atau password tidak sesuai.");
}

export function registerWithInviteCode(payload: {
    invite_code: string;
    display_name: string;
    email: string;
    username: string;
    password: string;
}): Promise<SessionInfo> {
    return postAuthJson("/auth/register", payload, "Gagal mendaftar dengan kode undangan.");
}

/** Exchange SAMSAKU_DEV_TOKEN for an HttpOnly SameSite=Strict session cookie (never persisted in localStorage). */
export async function loginWithServerToken(token: string): Promise<boolean> {
    const clean = token.trim();
    if (!clean) throw new Error("Masukkan password/token akses Anda.");
    let res: Response;
    try {
        res = await fetch(endpoint + "/auth/session", {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token: clean }),
            cache: "no-store",
        });
    } catch {
        throw new Error("API tidak terjangkau. Periksa koneksi dan alamat server SamSaku.");
    }
    if (!res.ok) {
        let msg = "Password/Token akses tidak sesuai.";
        try {
            const body = await res.json();
            if (typeof body.detail === "string") msg = body.detail;
        } catch {}
        throw new Error(msg);
    }
    cookieSessionActive = true;
    setSavedToken("");
    setAuthOfflineHint(true);
    return true;
}

export async function logoutServerSession(): Promise<void> {
    cookieSessionActive = false;
    setSavedToken("");
    await clearOfflineStore();
    try {
        await fetch(endpoint + "/auth/session", {
            method: "DELETE",
            credentials: "include",
            cache: "no-store",
        });
    } catch {
        // Ignore network errors on logout.
    }
}

export function wsEndpoint(): string {
    if (typeof window === "undefined") return "";
    if (endpoint.startsWith("https://")) return "wss://" + endpoint.slice(8) + "/ws";
    if (endpoint.startsWith("http://")) return "ws://" + endpoint.slice(7) + "/ws";
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const prefix = endpoint.startsWith("/") ? endpoint : "/" + endpoint;
    return `${proto}//${window.location.host}${prefix}/ws`;
}

export async function getAuthCredentials(): Promise<{ token?: string; dev_token?: string } | null> {
    if (hasSupabaseConfig()) {
        const client = await supabase();
        const token = (await client?.auth.getSession())?.data.session?.access_token;
        if (token) return { token };
    }
    if (cookieSessionActive) {
        // HttpOnly cookie is automatically sent during same-origin WS handshake.
        return {};
    }
    if (allowDev()) {
        const key = getSavedToken();
        if (key) return { dev_token: key };
    }
    return null;
}

export async function request(path: string, init: RequestInit = {}, asBlob = false): Promise<unknown> {
    const headers = new Headers(init.headers);
    if (init.body && typeof init.body === "string") headers.set("Content-Type", "application/json");
    headers.set("X-Client-Id", CLIENT_ID);
    let token: string | undefined;
    if (hasSupabaseConfig()) {
        const client = await supabase();
        token = (await client?.auth.getSession())?.data.session?.access_token;
    }
    let hasAuth = false;
    if (token) {
        headers.set("Authorization", "Bearer " + token);
        hasAuth = true;
    } else if (cookieSessionActive) {
        hasAuth = true;
    } else if (allowDev()) {
        const key = getSavedToken();
        if (key) {
            headers.set("X-Dev-Token", key);
            hasAuth = true;
        }
    }

    // Lazy-load demo store ONLY when unauthenticated so logged-in users never download demo.ts
    if (!hasAuth) {
        if (asBlob) {
            throw new Error("Hubungkan ke server SamSaku terlebih dahulu untuk mengunduh file.");
        }
        const { handleDemoRequest } = await import("./demo");
        return handleDemoRequest(path, init);
    }

    let res: Response;
    try {
        res = await fetch(endpoint + path, { ...init, headers, credentials: "include", cache: "no-store" });
    } catch {
        throw new NetworkOfflineError();
    }
    if (!res.ok) {
        let msg = res.statusText;
        try {
            const body = await res.json();
            msg =
                typeof body.detail === "string"
                    ? body.detail
                    : JSON.stringify(body.detail || body.error || body);
        } catch {}
        throw new ApiHttpError(res.status, "Permintaan gagal (" + res.status + "). " + msg);
    }
    if (asBlob) return res.blob();
    return res.status === 204 ? null : res.json();
}

export const get = <T,>(path: string) => request(path) as Promise<T>;
export const post = <T,>(path: string, body: unknown) =>
    request(path, { method: "POST", body: JSON.stringify(body) }) as Promise<T>;
export const postWithHeaders = <T,>(path: string, body: unknown, extraHeaders: Record<string, string>) =>
    request(path, { method: "POST", headers: extraHeaders, body: JSON.stringify(body) }) as Promise<T>;
export const put = <T,>(path: string, body: unknown) =>
    request(path, { method: "PUT", body: JSON.stringify(body) }) as Promise<T>;
export const patch = <T,>(path: string, body: unknown) =>
    request(path, { method: "PATCH", body: JSON.stringify(body) }) as Promise<T>;
export const del = <T,>(path: string) => request(path, { method: "DELETE" }) as Promise<T>;

export async function download(path: string, filename: string): Promise<void> {
    const blob = (await request(path, {}, true)) as Blob;
    saveBlob(blob, filename);
}

export async function postDownload(path: string, body: unknown, filename: string): Promise<void> {
    const blob = (await request(path, { method: "POST", body: JSON.stringify(body) }, true)) as Blob;
    saveBlob(blob, filename);
}

export function saveBlob(blob: Blob, name: string): void {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
