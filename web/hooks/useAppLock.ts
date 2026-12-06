"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
    type AppLockConfig,
    type AutoLockMinutes,
    getLockoutRemainingSeconds,
    hashPin,
    isValidPin,
    loadAppLockConfig,
    loadAppLockSession,
    saveAppLockSession,
    shouldStayUnlockedAfterReload,
    recordFailedPinAttempt,
    resetFailedPinAttempts,
    saveAppLockConfig,
    shouldAutoLockAfterBackground,
    verifyPinHash,
} from "../lib/appLock";
import {
    isBiometricLockAvailable,
    registerLocalBiometric,
    verifyLocalBiometric,
} from "../lib/webauthnLock";

export function useAppLock() {
    const [config, setConfig] = useState<AppLockConfig | null>(null);
    const [locked, setLocked] = useState(false);
    const [biometricAvailable, setBiometricAvailable] = useState(false);
    const hiddenAtRef = useRef<number | null>(null);
    const lockedRef = useRef(false);

    const applyLocked = useCallback((next: boolean) => {
        lockedRef.current = next;
        setLocked(next);
        if (next) {
            saveAppLockSession(null);
        } else {
            const now = Date.now();
            saveAppLockSession({ unlockedAt: now, lastSeenAt: now });
        }
    }, []);

    useEffect(() => {
        const stored = loadAppLockConfig();
        setConfig(stored);
        if (stored?.enabled) {
            // A refresh in the same tab keeps the unlock session; a new tab / cold start locks.
            const session = loadAppLockSession();
            if (shouldStayUnlockedAfterReload(session, stored.autoLockMinutes)) {
                lockedRef.current = false;
                saveAppLockSession({ unlockedAt: session!.unlockedAt, lastSeenAt: Date.now() });
            } else {
                applyLocked(true);
            }
        } else {
            saveAppLockSession(null);
        }
        void isBiometricLockAvailable().then(setBiometricAvailable);
    }, [applyLocked]);

    useEffect(() => {
        if (!config?.enabled) return;
        const stampLastSeen = () => {
            if (lockedRef.current) return;
            const session = loadAppLockSession();
            const now = Date.now();
            saveAppLockSession({ unlockedAt: session?.unlockedAt || now, lastSeenAt: now });
        };
        const onVisibility = () => {
            if (document.visibilityState === "hidden") {
                hiddenAtRef.current = Date.now();
                stampLastSeen();
            } else if (document.visibilityState === "visible") {
                if (shouldAutoLockAfterBackground(hiddenAtRef.current, config.autoLockMinutes)) {
                    applyLocked(true);
                }
                hiddenAtRef.current = null;
            }
        };
        document.addEventListener("visibilitychange", onVisibility);
        window.addEventListener("pagehide", stampLastSeen);
        return () => {
            document.removeEventListener("visibilitychange", onVisibility);
            window.removeEventListener("pagehide", stampLastSeen);
        };
    }, [config, applyLocked]);

    const persistConfig = useCallback((next: AppLockConfig | null) => {
        saveAppLockConfig(next);
        setConfig(next);
    }, []);

    const setupPin = useCallback(
        async (pin: string, autoLockMinutes: AutoLockMinutes = 1): Promise<void> => {
            if (!isValidPin(pin)) throw new Error("PIN harus terdiri dari 4 atau 6 digit angka.");
            const { hash, salt, algo } = await hashPin(pin);
            const next: AppLockConfig = {
                enabled: true,
                pinHash: hash,
                pinSalt: salt,
                hashAlgo: algo,
                pinLength: pin.length === 6 ? 6 : 4,
                autoLockMinutes,
                webauthnCredentialId: config?.webauthnCredentialId || null,
                failedAttempts: 0,
                lockedUntil: null,
            };
            persistConfig(next);
            // User just proved knowledge of the PIN: start an unlock session so a refresh does not re-lock.
            applyLocked(false);
        },
        [config?.webauthnCredentialId, persistConfig, applyLocked]
    );

    const unlockWithPin = useCallback(
        async (pin: string): Promise<{ ok: boolean; error?: string; lockoutSec?: number }> => {
            if (!config?.enabled) {
                applyLocked(false);
                return { ok: true };
            }
            const rem = getLockoutRemainingSeconds(config);
            if (rem > 0) {
                return { ok: false, error: `Terlalu banyak percobaan. Coba lagi dalam ${rem} detik.`, lockoutSec: rem };
            }
            const matched = await verifyPinHash(pin, config);
            if (matched) {
                persistConfig(resetFailedPinAttempts(config));
                applyLocked(false);
                return { ok: true };
            }
            const updated = recordFailedPinAttempt(config);
            persistConfig(updated);
            const nextRem = getLockoutRemainingSeconds(updated);
            if (nextRem > 0) {
                return {
                    ok: false,
                    error: `PIN salah 5 kali. Terkunci sementara ${nextRem} detik.`,
                    lockoutSec: nextRem,
                };
            }
            return { ok: false, error: `PIN tidak sesuai (${updated.failedAttempts}/5).` };
        },
        [config, persistConfig, applyLocked]
    );

    const unlockWithBiometric = useCallback(async (): Promise<boolean> => {
        if (!config?.webauthnCredentialId) return false;
        const ok = await verifyLocalBiometric(config.webauthnCredentialId);
        if (ok) {
            persistConfig(resetFailedPinAttempts(config));
            applyLocked(false);
        }
        return ok;
    }, [config, persistConfig, applyLocked]);

    const enableBiometric = useCallback(async (): Promise<void> => {
        if (!config?.enabled) throw new Error("Aktifkan PIN cadangan terlebih dahulu sebelum mengaktifkan biometrik.");
        const credId = await registerLocalBiometric();
        persistConfig({ ...config, webauthnCredentialId: credId });
    }, [config, persistConfig]);

    const disableBiometric = useCallback(() => {
        if (!config) return;
        persistConfig({ ...config, webauthnCredentialId: null });
    }, [config, persistConfig]);

    const setAutoLockMinutes = useCallback(
        (minutes: AutoLockMinutes) => {
            if (!config) return;
            persistConfig({ ...config, autoLockMinutes: minutes });
        },
        [config, persistConfig]
    );

    const disableLock = useCallback(
        async (currentPin: string): Promise<boolean> => {
            if (!config?.enabled) return true;
            const ok = await verifyPinHash(currentPin, config);
            if (!ok) return false;
            persistConfig(null);
            applyLocked(false);
            saveAppLockSession(null);
            return true;
        },
        [config, persistConfig, applyLocked]
    );

    const lockNow = useCallback(() => {
        if (config?.enabled) applyLocked(true);
    }, [config?.enabled, applyLocked]);

    const clearLockOnLogout = useCallback(() => {
        persistConfig(null);
        applyLocked(false);
        saveAppLockSession(null);
    }, [persistConfig, applyLocked]);

    return {
        config,
        locked,
        biometricAvailable,
        setupPin,
        unlockWithPin,
        unlockWithBiometric,
        enableBiometric,
        disableBiometric,
        setAutoLockMinutes,
        disableLock,
        lockNow,
        clearLockOnLogout,
    };
}
