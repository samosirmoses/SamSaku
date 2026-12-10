"use client";
import { Loader2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import {
    type FormActionSlot,
    getBusyButtonState,
    splitFormActions,
} from "../../lib/formActions";

export interface FormActionButton {
    id?: string;
    label: string;
    onClick?: () => void;
    type?: "button" | "submit";
    variant?: "default" | "primary" | "danger";
    disabled?: boolean;
    busy?: boolean;
    icon?: ReactNode;
    title?: string;
    className?: string;
}

export interface DestructiveActionConfig {
    label: string;
    onConfirm: () => void | Promise<unknown>;
    confirmMessage?: string;
    confirmLabel?: string;
    cancelLabel?: string;
    disabled?: boolean;
    busy?: boolean;
    icon?: ReactNode;
    /** Default true: tampilkan konfirmasi dua langkah dengan teks peringatan di baris tersendiri. */
    requireConfirm?: boolean;
    /** State konfirmasi opsional yang dikontrol oleh induk (mis. untuk reset saat pilihan berubah). */
    confirming?: boolean;
    onConfirmingChange?: (next: boolean) => void;
}

export interface FormActionsProps {
    /** Aksi utama (selalu dirender paling kanan). */
    primary?: FormActionButton | null;
    /** Satu atau beberapa aksi sekunder (dirender di kiri tombol utama). */
    secondary?: FormActionButton | FormActionButton[] | null;
    /** Aksi destruktif (dirender terpisah di sisi kiri). */
    destructive?: DestructiveActionConfig | null;
    /** Status busy bersama untuk form/sheet. */
    busy?: boolean;
    /** Kelas CSS tambahan pada wadah luar. */
    className?: string;
}

interface SlottedAction extends FormActionButton {
    key: string;
    slot: FormActionSlot;
}

function buttonClass(variant: FormActionButton["variant"], extra?: string): string {
    const parts = ["btn"];
    if (variant === "primary") parts.push("primary");
    if (variant === "danger") parts.push("danger");
    if (extra) parts.push(extra);
    return parts.join(" ");
}

/**
 * Footer tombol standar sesuai UI_UX_RULES §10:
 * - Destruktif terpisah di kiri
 * - Sekunder di kiri tombol utama, utama paling kanan
 * - Label tetap saat busy (aria-busy="true", disabled, spinner)
 * - Konfirmasi hapus dua langkah dengan teks peringatan di baris sendiri
 */
export function FormActions({
    primary,
    secondary,
    destructive,
    busy = false,
    className,
}: FormActionsProps) {
    const [internalConfirming, setInternalConfirming] = useState(false);
    const isControlled = destructive?.confirming !== undefined;
    const confirming = isControlled ? Boolean(destructive?.confirming) : internalConfirming;

    const setConfirming = (next: boolean) => {
        if (destructive?.onConfirmingChange) {
            destructive.onConfirmingChange(next);
        }
        if (!isControlled) {
            setInternalConfirming(next);
        }
    };

    if (destructive && destructive.requireConfirm !== false && confirming) {
        const confirmBusy = Boolean(destructive.busy ?? busy);
        const confirmState = getBusyButtonState(
            destructive.confirmLabel || "Ya, hapus",
            confirmBusy,
            destructive.disabled,
        );
        return (
            <div className={className ? `form-actions is-confirming ${className}` : "form-actions is-confirming"}>
                <p className="form-actions-confirm-text" role="alert">
                    {destructive.confirmMessage || "Yakin ingin menghapus item ini?"}
                </p>
                <div className="form-actions-confirm-btns">
                    <button
                        type="button"
                        className="btn"
                        disabled={confirmBusy}
                        onClick={() => setConfirming(false)}
                    >
                        {destructive.cancelLabel || "Batal"}
                    </button>
                    <button
                        type="button"
                        className="btn danger"
                        disabled={confirmState.disabled}
                        aria-busy={confirmState.ariaBusy}
                        onClick={() => {
                            void destructive.onConfirm();
                        }}
                    >
                        {confirmState.showSpinner ? (
                            <Loader2 size={14} className="spin-icon" aria-hidden="true" />
                        ) : (
                            destructive.icon
                        )}
                        {confirmState.label}
                    </button>
                </div>
            </div>
        );
    }

    const actions: SlottedAction[] = [];
    if (destructive) {
        const needConfirm = destructive.requireConfirm !== false;
        actions.push({
            key: "destructive",
            slot: "destructive",
            label: destructive.label,
            type: "button",
            variant: "default",
            disabled: Boolean(destructive.disabled || busy),
            busy: Boolean(destructive.busy),
            icon: destructive.icon,
            onClick: () => {
                if (needConfirm) {
                    setConfirming(true);
                } else {
                    void destructive.onConfirm();
                }
            },
        });
    }

    const secondaryList = Array.isArray(secondary) ? secondary : secondary ? [secondary] : [];
    secondaryList.forEach((btn, idx) => {
        actions.push({
            ...btn,
            key: btn.id || `secondary-${idx}`,
            slot: "secondary",
            type: btn.type || "button",
            variant: btn.variant || "default",
        });
    });

    if (primary) {
        actions.push({
            ...primary,
            key: primary.id || "primary",
            slot: "primary",
            type: primary.type || "button",
            variant: primary.variant || "primary",
        });
    }

    const { leading, trailing } = splitFormActions(actions);

    const renderAction = (action: SlottedAction) => {
        const isPrimary = action.slot === "primary";
        const isBusy = action.busy !== undefined ? action.busy : isPrimary ? busy : false;
        const isDisabled = Boolean(action.disabled || busy);
        const state = getBusyButtonState(action.label, isBusy, isDisabled);

        return (
            <button
                key={action.key}
                type={action.type || "button"}
                className={buttonClass(action.variant, action.className)}
                disabled={state.disabled}
                aria-busy={state.ariaBusy}
                title={action.title}
                onClick={action.onClick}
            >
                {state.showSpinner ? (
                    <Loader2 size={14} className="spin-icon" aria-hidden="true" />
                ) : (
                    action.icon
                )}
                {state.label}
            </button>
        );
    };

    return (
        <div className={className ? `form-actions ${className}` : "form-actions"}>
            {leading.length > 0 && (
                <div className="form-actions-leading">{leading.map(renderAction)}</div>
            )}
            {trailing.length > 0 && (
                <div className="form-actions-trailing">{trailing.map(renderAction)}</div>
            )}
        </div>
    );
}
