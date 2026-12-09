import pkg from "../package.json";
import { endpoint } from "./api";

export const WEB_VERSION: string = pkg.version;

export type ServerVersionState =
    | { status: "demo" }
    | { status: "loading" }
    | { status: "ok"; version: string }
    | { status: "offline" };

/**
 * Derive the public `/health` URL from the configured `/v1` API endpoint.
 * Examples:
 * - `/v1` -> `/health`
 * - `http://localhost:8000/v1` -> `http://localhost:8000/health`
 */
export function buildHealthUrl(apiEndpoint: string = endpoint): string {
    const trimmed = apiEndpoint.trim().replace(/\/+$/, "");
    const base = trimmed.replace(/\/v1$/i, "");
    return `${base}/health`;
}

/** Extract a non-empty `version` string from a `GET /health` JSON payload. */
export function parseHealthVersion(payload: unknown): string | null {
    if (!payload || typeof payload !== "object") return null;
    const raw = (payload as Record<string, unknown>).version;
    if (typeof raw !== "string") return null;
    const clean = raw.trim();
    return clean ? clean : null;
}

/** Fetch the server version from `GET /health` without authentication headers. */
export async function fetchServerVersion(
    apiEndpoint: string = endpoint,
    fetcher: typeof fetch = fetch,
    signal?: AbortSignal,
): Promise<string | null> {
    try {
        const res = await fetcher(buildHealthUrl(apiEndpoint), {
            method: "GET",
            credentials: "omit",
            cache: "no-store",
            signal,
        });
        if (!res.ok) return null;
        const body: unknown = await res.json();
        return parseHealthVersion(body);
    } catch {
        return null;
    }
}

/** Format the single-line web & server version caption for Profile -> Akun & Preferensi. */
export function formatVersionLine(webVersion: string, server: ServerVersionState): string {
    switch (server.status) {
        case "demo":
            return `SamSaku Web v${webVersion} · Server: mode contoh`;
        case "loading":
            return `SamSaku Web v${webVersion} · Server: …`;
        case "ok":
            return `SamSaku Web v${webVersion} · Server v${server.version}`;
        case "offline":
            return `SamSaku Web v${webVersion} · Server: tidak terhubung`;
    }
}
