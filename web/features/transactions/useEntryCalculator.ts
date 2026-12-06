"use client";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import {
    type CalcKey,
    type CalcState,
    calcCommit,
    calcExpressionLabel,
    calcPress,
    calcPreviewValue,
    createCalcState,
} from "../../lib/calculator";

export function useEntryCalculator({
    amount,
    autoOpenMobile,
    amountInputRef,
    onAmountChange,
}: {
    amount: string;
    autoOpenMobile: boolean;
    amountInputRef: RefObject<HTMLInputElement | null>;
    onAmountChange: (next: string) => void;
}) {
    const [numpadOpen, setNumpadOpen] = useState(false);
    const [isTouch, setIsTouch] = useState(false);
    const [calcState, setCalcState] = useState<CalcState>(() => createCalcState(amount));
    const lastEmitted = useRef<string | null>(null);

    useEffect(() => {
        if (typeof window === "undefined") return;
        const isMobileTouch =
            !!window.matchMedia?.("(max-width: 630px)").matches ||
            !!window.matchMedia?.("(pointer: coarse)").matches;
        setIsTouch(isMobileTouch);
        if (!autoOpenMobile) return;
        if (isMobileTouch) {
            setNumpadOpen(true);
            return;
        }
        const t = setTimeout(() => amountInputRef.current?.focus(), 40);
        return () => clearTimeout(t);
    }, [autoOpenMobile, amountInputRef]);

    useEffect(() => {
        if (lastEmitted.current === amount) {
            lastEmitted.current = null;
            return;
        }
        setCalcState(createCalcState(amount));
    }, [amount]);

    const handleNumpadKey = useCallback(
        (key: CalcKey) => {
            setCalcState(prev => {
                const next = calcPress(prev, key);
                const val = calcPreviewValue(next);
                const nextStr = val > 0 ? String(val) : "";
                lastEmitted.current = nextStr;
                onAmountChange(nextStr);
                return next;
            });
        },
        [onAmountChange]
    );

    const commitBeforeSubmit = useCallback(() => {
        setCalcState(prev => calcCommit(prev));
    }, []);

    return {
        numpadOpen,
        setNumpadOpen,
        isTouch,
        calcState,
        calcExpr: calcExpressionLabel(calcState),
        handleNumpadKey,
        commitBeforeSubmit,
    };
}
