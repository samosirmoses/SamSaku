/** Platform and PWA capability detection (Safari iOS Home Screen & Android Web Share Target). */

export const IOS_INSTALL_DISMISS_KEY = "samsaku-ios-install-dismissed";
const DISMISS_TTL_MS = 14 * 24 * 60 * 60 * 1000;

export type PlatformSignals = {
    userAgent: string;
    maxTouchPoints?: number;
    displayModeStandalone?: boolean;
    navigatorStandalone?: boolean;
};

/** Returns true ONLY on Safari iOS/iPadOS running inside a browser tab (not installed to Home Screen). */
export function detectIosSafariNonStandalone(sig: PlatformSignals): boolean {
    const ua = sig.userAgent || "";
    const isIosDevice =
        /iPhone|iPad|iPod/i.test(ua) ||
        (/Macintosh/i.test(ua) && (sig.maxTouchPoints ?? 0) > 1);
    if (!isIosDevice) return false;

    const isThirdPartyIosBrowser = /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/i.test(ua);
    const isWebKitSafari = /Safari/i.test(ua) && !isThirdPartyIosBrowser;
    if (!isWebKitSafari) return false;

    const isStandalone = Boolean(sig.displayModeStandalone || sig.navigatorStandalone);
    return !isStandalone;
}

export function detectCurrentIosSafariNonStandalone(): boolean {
    if (typeof window === "undefined" || typeof navigator === "undefined") return false;
    const nav = navigator as Navigator & { standalone?: boolean };
    return detectIosSafariNonStandalone({
        userAgent: navigator.userAgent || "",
        maxTouchPoints: navigator.maxTouchPoints || 0,
        displayModeStandalone: window.matchMedia?.("(display-mode: standalone)").matches ?? false,
        navigatorStandalone: Boolean(nav.standalone),
    });
}

export function isIosInstallBannerDismissed(nowMs = Date.now()): boolean {
    if (typeof window === "undefined") return true;
    try {
        const raw = localStorage.getItem(IOS_INSTALL_DISMISS_KEY);
        if (!raw) return false;
        const ts = Number(raw);
        if (!Number.isFinite(ts)) return false;
        return nowMs - ts < DISMISS_TTL_MS;
    } catch {
        return false;
    }
}

export function dismissIosInstallBanner(nowMs = Date.now()): void {
    if (typeof window === "undefined") return;
    try {
        localStorage.setItem(IOS_INSTALL_DISMISS_KEY, String(nowMs));
    } catch {}
}
