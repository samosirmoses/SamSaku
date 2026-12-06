"use client";
import { useCallback, useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { useBackLayer } from "../../hooks/useBackStack";

let openModalCount = 0;
let savedBodyOverflow = "";

export type ModalVariant = "default" | "sheet" | "drawer";

export function Modal({
    title,
    subtitle,
    children,
    onClose,
    wide = false,
    variant = "sheet",
}: {
    title: string;
    subtitle?: string;
    children: ReactNode;
    onClose: () => void;
    wide?: boolean;
    variant?: ModalVariant;
}) {
    const ref = useRef<HTMLDialogElement>(null);
    const closeRef = useRef(onClose);
    closeRef.current = onClose;
    const titleId = useId();

    const handleBack = useCallback(() => {
        closeRef.current?.();
        return true;
    }, []);
    useBackLayer(true, handleBack);

    useEffect(() => {
        const d = ref.current;
        const origin = document.activeElement as HTMLElement | null;
        d?.showModal();
        if (openModalCount === 0) {
            savedBodyOverflow = document.body.style.overflow;
            document.body.style.overflow = "hidden";
        }
        openModalCount += 1;
        return () => {
            openModalCount = Math.max(0, openModalCount - 1);
            if (openModalCount === 0) {
                document.body.style.overflow = savedBodyOverflow;
            }
            d?.close();
            origin?.focus();
        };
    }, []);

    const variantClass =
        variant === "drawer" ? "drawer-dialog" : variant === "sheet" ? "sheet-dialog" : "";

    return (
        <dialog
            className={`dialog ${variantClass} ${wide ? "wide-dialog" : ""}`.trim()}
            ref={ref}
            aria-labelledby={titleId}
            onCancel={e => {
                e.preventDefault();
                closeRef.current?.();
            }}
            onClick={e => {
                if (e.target === e.currentTarget) {
                    const r = e.currentTarget.getBoundingClientRect();
                    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) {
                        onClose();
                    }
                }
            }}
        >
            <div className="sheet-handle-wrap" aria-hidden="true">
                <span className="sheet-handle" />
            </div>
            <div className="dialog-header">
                <div className="dialog-title-group">
                    <h2 id={titleId}>{title}</h2>
                    {subtitle && <small className="dialog-subtitle">{subtitle}</small>}
                </div>
                <button type="button" className="icon-btn dialog-close-btn" aria-label="Tutup" onClick={onClose}>
                    <X size={19} />
                </button>
            </div>
            <div className="dialog-body">{children}</div>
        </dialog>
    );
}
