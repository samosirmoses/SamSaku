const SHARE_CACHE = "samsaku-share-v1";
const SHARE_KEY = "/_shared-receipt";

export type SharedReceiptPayload = {
    file: File;
    note?: string;
};

/** Peek whether a shared receipt is waiting in Cache Storage without consuming or deleting it. */
export async function hasPendingSharedReceipt(): Promise<boolean> {
    if (typeof window === "undefined" || !("caches" in window)) return false;
    try {
        const cache = await caches.open(SHARE_CACHE);
        const match = await cache.match(SHARE_KEY);
        return !!match;
    } catch {
        return false;
    }
}

/**
 * Consume a receipt image handed off by the PWA Web Share Target Service Worker.
 * Deletes the temporary cache entry and cleans `?shared=receipt` from the browser URL.
 */
export async function consumeSharedReceipt(): Promise<SharedReceiptPayload | null> {
    if (typeof window === "undefined" || !("caches" in window)) return null;
    try {
        const params = new URLSearchParams(window.location.search);
        const hasFlag = params.get("shared") === "receipt";
        const cache = await caches.open(SHARE_CACHE);
        const match = await cache.match(SHARE_KEY);

        if (hasFlag) {
            params.delete("shared");
            const qs = params.toString();
            const nextUrl = window.location.pathname + (qs ? `?${qs}` : "") + window.location.hash;
            window.history.replaceState({}, "", nextUrl);
        }

        if (!match) return null;
        await cache.delete(SHARE_KEY);

        const blob = await match.blob();
        if (!blob.size) return null;
        const rawFilename = match.headers.get("X-Share-Filename");
        const filename = rawFilename ? decodeURIComponent(rawFilename) : "bukti-share.jpg";
        const rawNote = match.headers.get("X-Share-Note");
        const note = rawNote ? decodeURIComponent(rawNote) : undefined;
        const type = match.headers.get("Content-Type") || blob.type || "image/jpeg";
        return {
            file: new File([blob], filename, { type }),
            note: note || undefined,
        };
    } catch {
        return null;
    }
}
