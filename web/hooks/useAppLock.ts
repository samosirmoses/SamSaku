"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
    type AppLockConfig,
    type AutoLockMinutes,
    getLockoutRemainingSeconds,
    hashPin,
    isValidPin,
    loadAppLockConfig,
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

    useEffect(() => {
        const stored = loadAppLockConfig();
        setConfig(stored);
        if (stored?.enabled) setLocked(true);
        void isBiometricLockAvailable().then(setBiometricAvailable);
    }, []);

    useEffect(() => {
        if (!config?.enabled) return;
        const onVisibility = () => {
            if (document.visibilityState === "hidden") {
                hiddenAtRef.current = Date.now();
            } else if (document.visibilityState === "visible") {
                if (shouldAutoLockAfterBackground(hiddenAtRef.current, config.autoLockMinutes)) {
                    setLocked(true);
                }
                hiddenAtRef.current = null;
            }
        };
        document.addEventListener("visibilitychange", onVisibility);
        return () => document.removeEventListener("visibilitychange", onVisibility);
    }, [config]);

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
        },
        [config?.webauthnCredentialId, persistConfig]
    );

    const unlockWithPin = useCallback(
        async (pin: string): Promise<{ ok: boolean; error?: string; lockoutSec?: number }> => {
            if (!config?.enabled) {
                setLocked(false);
                return { ok: true };
            }
            const rem = getLockoutRemainingSeconds(config);
            if (rem > 0) {
                return { ok: false, error: `Terlalu banyak percobaan. Coba lagi dalam ${rem} detik.`, lockoutSec: rem };
            }
            const matched = await verifyPinHash(pin, config);
            if (matched) {
                persistConfig(resetFailedPinAttempts(config));
                setLocked(false);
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
        [config, persistConfig]
    );

    const unlockWithBiometric = useCallback(async (): Promise<boolean> => {
        if (!config?.webauthnCredentialId) return false;
        const ok = await verifyLocalBiometric(config.webauthnCredentialId);
        if (ok) {
            persistConfig(resetFailedPinAttempts(config));
            setLocked(false);
        }
        return ok;
    }, [config, persistConfig]);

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
            setLocked(false);
            return true;
        },
        [config, persistConfig]
    );

    const lockNow = useCallback(() => {
        if (config?.enabled) setLocked(true);
    }, [config?.enabled]);

    const clearLockOnLogout = useCallback(() => {
        persistConfig(null);
        setLocked(false);
    }, [persistConfig]);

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
