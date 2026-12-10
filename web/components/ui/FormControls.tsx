"use client";
import type { ReactNode } from "react";
import { AlertCircle } from "lucide-react";

export function ErrorNote({
    message,
    reserveSpace = false,
}: {
    message: string;
    reserveSpace?: boolean;
}) {
    if (!message && !reserveSpace) return null;
    if (!message) {
        return (
            <p className="error-note is-empty" aria-hidden="true">
                <AlertCircle size={17} />
                <span>&nbsp;</span>
            </p>
        );
    }
    return (
        <p className="error-note" role="alert">
            <AlertCircle size={17} />
            <span>{message}</span>
        </p>
    );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
    return (
        <label className="field">
            <span>{label}</span>
            {children}
        </label>
    );
}
