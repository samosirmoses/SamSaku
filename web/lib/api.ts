import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const endpoint = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/v1").replace(/\/$/, "");
let sb: SupabaseClient | null = null;

export function supabase(): SupabaseClient | null {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (url && key && !sb) sb = createClient(url, key, { auth: { flowType: "pkce" } });
    return sb;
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
        localStorage.setItem("samsaku-dev", token);
    } else {
        sessionStorage.removeItem("samsaku-dev");
        localStorage.removeItem("samsaku-dev");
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
    const token = (await supabase()?.auth.getSession())?.data.session?.access_token;
    if (token) return { token };
    if (allowDev()) {
        const key = getSavedToken();
        if (key) return { dev_token: key };
    }
    return null;
}

export async function request(path: string, init: RequestInit = {}, asBlob = false): Promise<unknown> {
    const headers = new Headers(init.headers);
    if (init.body && typeof init.body === "string") headers.set("Content-Type", "application/json");
    const token = (await supabase()?.auth.getSession())?.data.session?.access_token;
    let hasAuth = false;
    if (token) {
        headers.set("Authorization", "Bearer " + token);
        hasAuth = true;
    } else if (allowDev()) {
        const key = getSavedToken();
        if (key) {
            headers.set("X-Dev-Token", key);
            hasAuth = true;
        }
    }

    // Lazy-load demo store ONLY when unauthenticated so logged-in users never download demo.ts (24KB)
    if (!hasAuth && !asBlob) {
        const { handleDemoRequest } = await import("./demo");
        return handleDemoRequest(path, init);
    }

    let res: Response;
    try {
        res = await fetch(endpoint + path, { ...init, headers, cache: "no-store" });
    } catch {
        throw new Error("API tidak terjangkau. Periksa koneksi dan alamat server SamSaku.");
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
        throw new Error("Permintaan gagal (" + res.status + "). " + msg);
    }
    if (asBlob) return res.blob();
    return res.status === 204 ? null : res.json();
}

export const get = <T,>(path: string) => request(path) as Promise<T>;
export const post = <T,>(path: string, body: unknown) =>
    request(path, { method: "POST", body: JSON.stringify(body) }) as Promise<T>;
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
