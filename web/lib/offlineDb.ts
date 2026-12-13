/** Lightweight IndexedDB persistence for authenticated bootstrap snapshots and offline transaction outbox. */
import type { Data, Transaction } from "./domain";

const DB_NAME = "samsaku-offline-v1";
const DB_VERSION = 1;
const STORE_SNAPSHOTS = "snapshots";
const STORE_OUTBOX = "outbox";
export const AUTH_HINT_KEY = "samsaku-was-authed";
export const AUTH_USER_KEY = "samsaku-auth-uid";

export function getAuthOfflineUserId(): string {
    if (typeof window === "undefined") return "";
    try {
        return localStorage.getItem(AUTH_USER_KEY) || "";
    } catch {
        return "";
    }
}

export function setAuthOfflineUserId(uid: string | null): void {
    if (typeof window === "undefined") return;
    try {
        if (uid) localStorage.setItem(AUTH_USER_KEY, uid);
        else localStorage.removeItem(AUTH_USER_KEY);
    } catch {}
}

export type CachedSnapshot = {
    month: string;
    data: Data;
    cachedAt: number;
};

export type PendingOutboxItem = {
    id: string;
    createdAt: number;
    payload: Record<string, unknown>;
    preview: Transaction;
    attempts: number;
    lastError?: string;
};

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
    if (typeof window === "undefined" || typeof window.indexedDB === "undefined") {
        return Promise.resolve(null);
    }
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(resolve => {
        try {
            const req = window.indexedDB.open(DB_NAME, DB_VERSION);
            req.onupgradeneeded = () => {
                const db = req.result;
                if (!db.objectStoreNames.contains(STORE_SNAPSHOTS)) {
                    db.createObjectStore(STORE_SNAPSHOTS, { keyPath: "month" });
                }
                if (!db.objectStoreNames.contains(STORE_OUTBOX)) {
                    db.createObjectStore(STORE_OUTBOX, { keyPath: "id" });
                }
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => resolve(null);
            req.onblocked = () => resolve(null);
        } catch {
            resolve(null);
        }
    });
    return dbPromise;
}

export function setAuthOfflineHint(active: boolean): void {
    if (typeof window === "undefined") return;
    try {
        if (active) localStorage.setItem(AUTH_HINT_KEY, "1");
        else localStorage.removeItem(AUTH_HINT_KEY);
    } catch {}
}

export function hasAuthOfflineHint(): boolean {
    if (typeof window === "undefined") return false;
    try {
        return localStorage.getItem(AUTH_HINT_KEY) === "1";
    } catch {
        return false;
    }
}

export async function saveBootstrapSnapshot(month: string, data: Data, cachedAt: number): Promise<void> {
    const db = await openDb();
    if (!db || !month) return;
    await new Promise<void>(resolve => {
        try {
            const tx = db.transaction(STORE_SNAPSHOTS, "readwrite");
            tx.objectStore(STORE_SNAPSHOTS).put({ month, data, cachedAt } satisfies CachedSnapshot);
            tx.oncomplete = () => resolve();
            tx.onerror = () => resolve();
            tx.onabort = () => resolve();
        } catch {
            resolve();
        }
    });
}

export async function loadBootstrapSnapshot(month?: string): Promise<CachedSnapshot | null> {
    const db = await openDb();
    if (!db) return null;
    return new Promise<CachedSnapshot | null>(resolve => {
        try {
            const tx = db.transaction(STORE_SNAPSHOTS, "readonly");
            const store = tx.objectStore(STORE_SNAPSHOTS);
            if (month) {
                const req = store.get(month);
                req.onsuccess = () => {
                    if (req.result) {
                        resolve(req.result as CachedSnapshot);
                        return;
                    }
                    const allReq = store.getAll();
                    allReq.onsuccess = () => {
                        const rows = (allReq.result as CachedSnapshot[]) || [];
                        rows.sort((a, b) => b.cachedAt - a.cachedAt);
                        resolve(rows[0] || null);
                    };
                    allReq.onerror = () => resolve(null);
                };
                req.onerror = () => resolve(null);
                return;
            }
            const allReq = store.getAll();
            allReq.onsuccess = () => {
                const rows = (allReq.result as CachedSnapshot[]) || [];
                rows.sort((a, b) => b.cachedAt - a.cachedAt);
                resolve(rows[0] || null);
            };
            allReq.onerror = () => resolve(null);
        } catch {
            resolve(null);
        }
    });
}

export async function listOutboxItems(): Promise<PendingOutboxItem[]> {
    const db = await openDb();
    if (!db) return [];
    return new Promise<PendingOutboxItem[]>(resolve => {
        try {
            const tx = db.transaction(STORE_OUTBOX, "readonly");
            const req = tx.objectStore(STORE_OUTBOX).getAll();
            req.onsuccess = () => {
                const rows = (req.result as PendingOutboxItem[]) || [];
                rows.sort((a, b) => a.createdAt - b.createdAt);
                resolve(rows);
            };
            req.onerror = () => resolve([]);
        } catch {
            resolve([]);
        }
    });
}

export async function putOutboxItem(item: PendingOutboxItem): Promise<void> {
    const db = await openDb();
    if (!db) return;
    await new Promise<void>(resolve => {
        try {
            const tx = db.transaction(STORE_OUTBOX, "readwrite");
            tx.objectStore(STORE_OUTBOX).put(item);
            tx.oncomplete = () => resolve();
            tx.onerror = () => resolve();
            tx.onabort = () => resolve();
        } catch {
            resolve();
        }
    });
}

export async function deleteOutboxItem(id: string): Promise<void> {
    const db = await openDb();
    if (!db) return;
    await new Promise<void>(resolve => {
        try {
            const tx = db.transaction(STORE_OUTBOX, "readwrite");
            tx.objectStore(STORE_OUTBOX).delete(id);
            tx.oncomplete = () => resolve();
            tx.onerror = () => resolve();
            tx.onabort = () => resolve();
        } catch {
            resolve();
        }
    });
}

/** Wipe all offline snapshots and pending outbox items (always called on logout). */
export async function clearOfflineStore(): Promise<void> {
    setAuthOfflineHint(false);
    const db = await openDb();
    if (!db) return;
    await new Promise<void>(resolve => {
        try {
            const tx = db.transaction([STORE_SNAPSHOTS, STORE_OUTBOX], "readwrite");
            tx.objectStore(STORE_SNAPSHOTS).clear();
            tx.objectStore(STORE_OUTBOX).clear();
            tx.oncomplete = () => resolve();
            tx.onerror = () => resolve();
            tx.onabort = () => resolve();
        } catch {
            resolve();
        }
    });
}

/**
 * Hapus snapshot bootstrap di perangkat ini setelah reset data akun ini, supaya bulan lain yang
 * pernah disimpan offline tidak lagi menampilkan data yang sudah dihapus. Antrean outbox dibiarkan:
 * snapshot di perangkat sudah dikosongkan saat ganti akun, jadi isinya selalu milik akun aktif.
 */
export async function clearBootstrapSnapshots(): Promise<void> {
    const db = await openDb();
    if (!db) return;
    await new Promise<void>(resolve => {
        try {
            const tx = db.transaction(STORE_SNAPSHOTS, "readwrite");
            tx.objectStore(STORE_SNAPSHOTS).clear();
            tx.oncomplete = () => resolve();
            tx.onerror = () => resolve();
            tx.onabort = () => resolve();
        } catch {
            resolve();
        }
    });
}
