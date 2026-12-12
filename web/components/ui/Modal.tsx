"use client";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { useBackLayer } from "../../hooks/useBackStack";

let openModalCount = 0;
let savedBodyOverflow = "";

/** Lama animasi keluar dialog/sheet; sama dengan `--dur-fast` + sedikit jeda di motion.css. */
export const MODAL_EXIT_MS = 160;

function prefersReducedMotion(): boolean {
    return typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
}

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
    const [closing, setClosing] = useState(false);
    const closingRef = useRef(false);
    const mountedRef = useRef(true);

    // Tutup dari dalam dialog (X, Esc, backdrop, tombol kembali) diberi animasi keluar singkat.
    // Bila pemanggil menolak menutup (mis. sedang memproses), dialog kembali tampil.
    const requestClose = useCallback(() => {
        if (closingRef.current) return;
        if (prefersReducedMotion()) {
            closeRef.current?.();
            return;
        }
        closingRef.current = true;
        setClosing(true);
        window.setTimeout(() => {
            closeRef.current?.();
            window.setTimeout(() => {
                if (!mountedRef.current) return;
                closingRef.current = false;
                setClosing(false);
            }, 0);
        }, MODAL_EXIT_MS);
    }, []);

    const handleBack = useCallback(() => {
        requestClose();
        return true;
    }, [requestClose]);
    useBackLayer(true, handleBack);

    useEffect(() => {
        mountedRef.current = true;
        const d = ref.current;
        const origin = document.activeElement as HTMLElement | null;
        d?.showModal();
        if (openModalCount === 0) {
            savedBodyOverflow = document.body.style.overflow;
            document.body.style.overflow = "hidden";
        }
        openModalCount += 1;
        return () => {
            mountedRef.current = false;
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
            className={`dialog ${variantClass} ${wide ? "wide-dialog" : ""} ${closing ? "is-closing" : ""}`.replace(/\s+/g, " ").trim()}
            ref={ref}
            aria-labelledby={titleId}
            onCancel={e => {
                e.preventDefault();
                requestClose();
            }}
            onClick={e => {
                if (e.target === e.currentTarget) {
                    const r = e.currentTarget.getBoundingClientRect();
                    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) {
                        requestClose();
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
                <button type="button" className="icon-btn dialog-close-btn" aria-label="Tutup" onClick={requestClose}>
                    <X size={19} />
                </button>
            </div>
            <div className="dialog-body">{children}</div>
        </dialog>
    );
}
