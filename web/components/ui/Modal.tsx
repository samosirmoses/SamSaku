"use client";
import { useCallback, useEffect, useId, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { X } from "lucide-react";
import { m, useDragControls, useMotionValue, type PanInfo } from "motion/react";
import { useBackLayer } from "../../hooks/useBackStack";

let openModalCount = 0;
let savedBodyOverflow = "";

/** Lama animasi keluar dialog/sheet; sama dengan `--dur-fast` + sedikit jeda di motion.css. */
export const MODAL_EXIT_MS = 160;

function prefersReducedMotion(): boolean {
    return typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
}

/** Seret turun sejauh ini (px) atau secepat ini (px/detik) untuk menutup sheet. */
const DRAG_CLOSE_OFFSET = 120;
const DRAG_CLOSE_VELOCITY = 600;

/** Sheet dan drawer tampil sebagai lembar bawah di layar ≤768px; hanya di sana bisa diseret. */
function useSheetLayout(enabled: boolean): boolean {
    const [isSheet, setIsSheet] = useState(false);
    useEffect(() => {
        if (!enabled || typeof window.matchMedia !== "function") return;
        const mq = window.matchMedia("(max-width: 768px)");
        const sync = () => setIsSheet(mq.matches);
        sync();
        mq.addEventListener("change", sync);
        return () => mq.removeEventListener("change", sync);
    }, [enabled]);
    return enabled && isSheet;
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
    const [draggedOut, setDraggedOut] = useState(false);
    const canDrag = useSheetLayout(variant !== "default");
    const dragControls = useDragControls();
    const y = useMotionValue(0);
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

    // Sheet diseret dari pegangan atau judul; dilepas cukup jauh/cepat → meluncur keluar dari posisi jari.
    const startDrag = (e: PointerEvent<HTMLElement>) => {
        if (!canDrag || closingRef.current || (e.target as HTMLElement).closest("button")) return;
        dragControls.start(e);
    };

    const finishDrag = (_: unknown, info: PanInfo) => {
        if (info.offset.y < DRAG_CLOSE_OFFSET && info.velocity.y < DRAG_CLOSE_VELOCITY) return;
        const d = ref.current;
        if (!d || closingRef.current) return;
        closingRef.current = true;
        y.stop();
        setDraggedOut(true);
        d.classList.add("is-dragged-out");
        y.set(d.offsetHeight + 24);
        window.setTimeout(() => {
            closeRef.current?.();
            // Bila pemanggil menolak menutup, sheet kembali ke tempatnya.
            window.setTimeout(() => {
                if (!mountedRef.current) return;
                y.set(0);
                window.setTimeout(() => {
                    if (!mountedRef.current) return;
                    closingRef.current = false;
                    d.classList.remove("is-dragged-out");
                    setDraggedOut(false);
                }, MODAL_EXIT_MS);
            }, 0);
        }, MODAL_EXIT_MS);
    };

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
        <m.dialog
            className={`dialog ${variantClass} ${wide ? "wide-dialog" : ""} ${closing ? "is-closing" : ""} ${draggedOut ? "is-dragged-out" : ""}`.replace(/\s+/g, " ").trim()}
            ref={ref}
            style={{ y }}
            drag={canDrag ? "y" : false}
            dragListener={false}
            dragControls={dragControls}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 1 }}
            dragMomentum={false}
            dragTransition={{ bounceStiffness: 500, bounceDamping: 50 }}
            onDragEnd={finishDrag}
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
            <div className="sheet-handle-wrap" aria-hidden="true" onPointerDown={startDrag}>
                <span className="sheet-handle" />
            </div>
            <div className="dialog-header" onPointerDown={startDrag}>
                <div className="dialog-title-group">
                    <h2 id={titleId}>{title}</h2>
                    {subtitle && <small className="dialog-subtitle">{subtitle}</small>}
                </div>
                <button type="button" className="icon-btn dialog-close-btn" aria-label="Tutup" onClick={requestClose}>
                    <X size={19} />
                </button>
            </div>
            <div className="dialog-body">{children}</div>
        </m.dialog>
    );
}
