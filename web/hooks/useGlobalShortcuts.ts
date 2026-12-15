"use client";
import { useEffect } from "react";

function isEditableTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
    return target.isContentEditable || !!target.closest("[contenteditable='true']");
}

/** Desktop global keyboard shortcuts: press C or N to open quick entry when idle. */
export function useGlobalShortcuts({
    enabled,
    onNewEntry,
}: {
    enabled: boolean;
    onNewEntry: () => void;
}) {
    useEffect(() => {
        if (!enabled) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
            if (isEditableTarget(e.target)) return;
            if (document.querySelector("dialog[open]")) return;
            const key = e.key.toLowerCase();
            if (key === "c" || key === "n") {
                e.preventDefault();
                onNewEntry();
            }
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [enabled, onNewEntry]);
}
