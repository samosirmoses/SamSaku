/** Local UI Screen Lock (PIN PBKDF2-HMAC-SHA256 + cooldown). Never used for DB encryption (0% data loss risk). */

export const APP_LOCK_STORAGE_KEY = "samsaku-app-lock-v1";
export const MAX_FAILED_PIN_ATTEMPTS = 5;
export const LOCKOUT_COOLDOWN_MS = 30_000;
const PBKDF2_ITERATIONS = 100_000;

export type AutoLockMinutes = 0 | 1 | 5 | 15;

export type AppLockConfig = {
    enabled: boolean;
    pinHash: string;
    pinSalt: string;
    hashAlgo: "pbkdf2-sha256" | "fallback-v1";
    pinLength: 4 | 6;
    autoLockMinutes: AutoLockMinutes;
    webauthnCredentialId?: string | null;
    failedAttempts: number;
    lockedUntil?: number | null;
};

export function isValidPin(pin: string): boolean {
    return /^\d{4}$/.test(pin) || /^\d{6}$/.test(pin);
}

function bytesToBase64(bytes: Uint8Array): string {
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    if (typeof btoa === "function") return btoa(bin);
    return Buffer.from(bytes).toString("base64");
}

function base64ToBytes(b64: string): Uint8Array {
    if (typeof atob === "function") {
        const bin = atob(b64);
        const out = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return out;
    }
    return new Uint8Array(Buffer.from(b64, "base64"));
}

function randomBytes(length: number): Uint8Array {
    const out = new Uint8Array(length);
    if (typeof globalThis.crypto?.getRandomValues === "function") {
        globalThis.crypto.getRandomValues(out);
    } else {
        for (let i = 0; i < length; i++) out[i] = Math.floor(Math.random() * 256);
    }
    return out;
}

/** Deterministic salted stretching fallback for non-HTTPS LAN environments where SubtleCrypto is absent. */
function fallbackHash(pin: string, saltB64: string): string {
    let state = `${saltB64}:${pin}:samsaku-lock`;
    let h1 = 0x811c9dc5;
    let h2 = 0x9e3779b9;
    for (let round = 0; round < 8192; round++) {
        for (let i = 0; i < state.length; i++) {
            const c = state.charCodeAt(i);
            h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
            h2 = Math.imul(h2 ^ (c + round), 0x85ebca6b) >>> 0;
        }
        state = `${h1.toString(16)}:${h2.toString(16)}`;
    }
    return `${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}`;
}

export async function hashPin(
    pin: string,
    existingSaltB64?: string
): Promise<{ hash: string; salt: string; algo: "pbkdf2-sha256" | "fallback-v1" }> {
    const saltBytes = existingSaltB64 ? base64ToBytes(existingSaltB64) : randomBytes(16);
    const salt = bytesToBase64(saltBytes);
    const subtle = globalThis.crypto?.subtle;
    if (subtle && typeof TextEncoder !== "undefined") {
        const enc = new TextEncoder();
        const key = await subtle.importKey("raw", enc.encode(pin), "PBKDF2", false, ["deriveBits"]);
        const bits = await subtle.deriveBits(
            { name: "PBKDF2", hash: "SHA-256", salt: saltBytes as BufferSource, iterations: PBKDF2_ITERATIONS },
            key,
            256
        );
        return { hash: bytesToBase64(new Uint8Array(bits)), salt, algo: "pbkdf2-sha256" };
    }
    return { hash: fallbackHash(pin, salt), salt, algo: "fallback-v1" };
}

function constantTimeEqual(a: string, b: string): boolean {
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) {
        diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    }
    return diff === 0;
}

export async function verifyPinHash(pin: string, config: AppLockConfig): Promise<boolean> {
    if (!config.enabled || !config.pinHash || !config.pinSalt) return false;
    if (config.hashAlgo === "fallback-v1") {
        return constantTimeEqual(fallbackHash(pin, config.pinSalt), config.pinHash);
    }
    const { hash, algo } = await hashPin(pin, config.pinSalt);
    if (algo !== "pbkdf2-sha256") return false;
    return constantTimeEqual(hash, config.pinHash);
}

export function getLockoutRemainingSeconds(config: AppLockConfig | null, nowMs = Date.now()): number {
    if (!config?.lockedUntil || config.lockedUntil <= nowMs) return 0;
    return Math.ceil((config.lockedUntil - nowMs) / 1000);
}

export function recordFailedPinAttempt(config: AppLockConfig, nowMs = Date.now()): AppLockConfig {
    const nextAttempts = (config.failedAttempts || 0) + 1;
    const hitLimit = nextAttempts >= MAX_FAILED_PIN_ATTEMPTS;
    return {
        ...config,
        failedAttempts: hitLimit ? 0 : nextAttempts,
        lockedUntil: hitLimit ? nowMs + LOCKOUT_COOLDOWN_MS : config.lockedUntil ?? null,
    };
}

export function resetFailedPinAttempts(config: AppLockConfig): AppLockConfig {
    return { ...config, failedAttempts: 0, lockedUntil: null };
}

export function shouldAutoLockAfterBackground(
    hiddenAtMs: number | null,
    autoLockMinutes: AutoLockMinutes,
    nowMs = Date.now()
): boolean {
    if (!hiddenAtMs) return false;
    if (autoLockMinutes <= 0) return true;
    return nowMs - hiddenAtMs >= autoLockMinutes * 60_000;
}

export function loadAppLockConfig(): AppLockConfig | null {
    if (typeof window === "undefined") return null;
    try {
        const raw = localStorage.getItem(APP_LOCK_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as Partial<AppLockConfig>;
        if (!parsed.enabled || !parsed.pinHash || !parsed.pinSalt) return null;
        return {
            enabled: true,
            pinHash: String(parsed.pinHash),
            pinSalt: String(parsed.pinSalt),
            hashAlgo: parsed.hashAlgo === "fallback-v1" ? "fallback-v1" : "pbkdf2-sha256",
            pinLength: parsed.pinLength === 6 ? 6 : 4,
            autoLockMinutes: ([0, 1, 5, 15].includes(Number(parsed.autoLockMinutes))
                ? Number(parsed.autoLockMinutes)
                : 1) as AutoLockMinutes,
            webauthnCredentialId: parsed.webauthnCredentialId || null,
            failedAttempts: Number(parsed.failedAttempts || 0),
            lockedUntil: parsed.lockedUntil ? Number(parsed.lockedUntil) : null,
        };
    } catch {
        return null;
    }
}

export function saveAppLockConfig(config: AppLockConfig | null): void {
    if (typeof window === "undefined") return;
    try {
        if (!config) localStorage.removeItem(APP_LOCK_STORAGE_KEY);
        else localStorage.setItem(APP_LOCK_STORAGE_KEY, JSON.stringify(config));
    } catch {}
}

/**
 * Per-tab unlock session (sessionStorage). Survives a page refresh in the same tab but is
 * cleared when the tab/PWA is closed, so a reload no longer forces PIN/biometric again while
 * a cold start still does. `lastSeenAt` is stamped on hide/pagehide so the auto-lock timer
 * keeps working across reloads (incl. mobile tab discards).
 */
export const APP_LOCK_SESSION_KEY = "samsaku-app-lock-session-v1";
/** Grace window for "lock immediately" (0 minutes) so a plain refresh does not re-lock. */
export const REFRESH_GRACE_MS = 15_000;

export type AppLockSession = { unlockedAt: number; lastSeenAt: number };

export function shouldStayUnlockedAfterReload(
    session: AppLockSession | null,
    autoLockMinutes: AutoLockMinutes,
    nowMs = Date.now()
): boolean {
    if (!session || !session.unlockedAt || !session.lastSeenAt) return false;
    const elapsed = nowMs - session.lastSeenAt;
    if (elapsed < 0) return false;
    const windowMs = autoLockMinutes <= 0 ? REFRESH_GRACE_MS : autoLockMinutes * 60_000;
    return elapsed < windowMs;
}

export function loadAppLockSession(): AppLockSession | null {
    if (typeof window === "undefined") return null;
    try {
        const raw = sessionStorage.getItem(APP_LOCK_SESSION_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as Partial<AppLockSession>;
        const unlockedAt = Number(parsed.unlockedAt || 0);
        const lastSeenAt = Number(parsed.lastSeenAt || 0);
        if (!unlockedAt || !lastSeenAt) return null;
        return { unlockedAt, lastSeenAt };
    } catch {
        return null;
    }
}

export function saveAppLockSession(session: AppLockSession | null): void {
    if (typeof window === "undefined") return;
    try {
        if (!session) sessionStorage.removeItem(APP_LOCK_SESSION_KEY);
        else sessionStorage.setItem(APP_LOCK_SESSION_KEY, JSON.stringify(session));
    } catch {}
}
