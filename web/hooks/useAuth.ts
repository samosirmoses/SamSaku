"use client";
import { useCallback, useEffect, useState } from "react";
import {
    checkServerSession,
    hasSupabaseConfig,
    logoutServerSession,
    setCookieSessionActive,
    supabase,
} from "../lib/api";
import { clearOfflineStore, setAuthOfflineHint } from "../lib/offlineDb";

export function useAuth() {
    const [authed, setAuthed] = useState(false);
    const [demoMode, setDemoMode] = useState(true);
    const [ready, setReady] = useState(false);

    useEffect(() => {
        let alive = true;
        let unsubscribe: (() => void) | undefined;

        async function init() {
            const cookieOk = await checkServerSession();
            if (!alive) return;
            if (cookieOk) {
                setAuthed(true);
                setDemoMode(false);
                setReady(true);
                return;
            }
            if (hasSupabaseConfig()) {
                const sb = await supabase();
                if (!alive) return;
                if (sb) {
                    const { data } = await sb.auth.getSession();
                    if (!alive) return;
                    const ok = !!data.session;
                    setAuthOfflineHint(ok);
                    setAuthed(ok);
                    setDemoMode(!ok);
                    setReady(true);
                    const listen = sb.auth.onAuthStateChange((_ev, session) => {
                        if (!alive) return;
                        const nextOk = !!session;
                        setAuthOfflineHint(nextOk);
                        if (!nextOk) void clearOfflineStore();
                        setAuthed(nextOk);
                        setDemoMode(!nextOk);
                        setReady(true);
                    });
                    unsubscribe = () => listen.data.subscription.unsubscribe();
                    return;
                }
            }
            setAuthed(false);
            setDemoMode(true);
            setReady(true);
        }

        void init();

        if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
            navigator.serviceWorker.register("/sw.js").catch(() => {});
        }
        return () => {
            alive = false;
            unsubscribe?.();
        };
    }, []);

    const markConnected = useCallback(() => {
        setAuthOfflineHint(true);
        setAuthed(true);
        setDemoMode(false);
    }, []);

    const logout = useCallback(async (): Promise<string | null> => {
        if (hasSupabaseConfig()) {
            const sb = await supabase();
            const { error } = (await sb?.auth.signOut()) || {};
            if (error) return error.message;
        }
        setCookieSessionActive(false);
        await logoutServerSession();
        await clearOfflineStore();
        setAuthed(false);
        setDemoMode(true);
        return null;
    }, []);

    return { authed, demoMode, ready, markConnected, logout };
}
