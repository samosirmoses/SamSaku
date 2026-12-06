"use client";
import { useCallback, useEffect, useState } from "react";
import {
    fetchSessionInfo,
    hasSupabaseConfig,
    logoutServerSession,
    setCookieSessionActive,
    supabase,
} from "../lib/api";
import type { AuthUser } from "../lib/domain";
import { clearOfflineStore, setAuthOfflineHint, setAuthOfflineUserId } from "../lib/offlineDb";

export function useAuth() {
    const [authed, setAuthed] = useState(false);
    const [demoMode, setDemoMode] = useState(false);
    const [needsSetup, setNeedsSetup] = useState(false);
    const [user, setUser] = useState<AuthUser | null>(null);
    const [ready, setReady] = useState(false);

    useEffect(() => {
        let alive = true;
        let unsubscribe: (() => void) | undefined;

        async function init() {
            const info = await fetchSessionInfo();
            if (!alive) return;
            setNeedsSetup(info.needsSetup);
            if (info.authenticated) {
                setUser(info.user);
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
                    setDemoMode(false);
                    setReady(true);
                    const listen = sb.auth.onAuthStateChange((_ev, session) => {
                        if (!alive) return;
                        const nextOk = !!session;
                        setAuthOfflineHint(nextOk);
                        if (!nextOk) void clearOfflineStore();
                        setAuthed(nextOk);
                        if (nextOk) setDemoMode(false);
                        setReady(true);
                    });
                    unsubscribe = () => listen.data.subscription.unsubscribe();
                    return;
                }
            }
            setUser(null);
            setAuthed(false);
            setDemoMode(false);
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

    const markConnected = useCallback((nextUser?: AuthUser | null) => {
        setAuthOfflineHint(true);
        if (nextUser?.id) setAuthOfflineUserId(nextUser.id);
        if (nextUser !== undefined) setUser(nextUser);
        setNeedsSetup(false);
        setAuthed(true);
        setDemoMode(false);
    }, []);

    const enterDemoMode = useCallback(() => {
        setDemoMode(true);
    }, []);

    const exitDemoMode = useCallback(() => {
        setDemoMode(false);
    }, []);

    const logout = useCallback(async (): Promise<string | null> => {
        if (hasSupabaseConfig()) {
            const sb = await supabase();
            const { error } = (await sb?.auth.signOut()) || {};
            if (error) return error.message;
        }
        setCookieSessionActive(false);
        setAuthOfflineUserId(null);
        await logoutServerSession();
        await clearOfflineStore();
        setUser(null);
        setAuthed(false);
        setDemoMode(false);
        return null;
    }, []);

    return {
        authed,
        demoMode,
        needsSetup,
        user,
        setUser,
        ready,
        markConnected,
        enterDemoMode,
        exitDemoMode,
        logout,
    };
}
