"use client";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import {
    type CalcKey,
    type CalcState,
    calcCommit,
    calcExpressionLabel,
    calcPress,
    calcPreviewValue,
    createCalcState,
    parseCalcExpression,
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
    const amountRef = useRef(amount);
    amountRef.current = amount;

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
                if (nextStr !== amountRef.current) {
                    lastEmitted.current = nextStr;
                    onAmountChange(nextStr);
                }
                return next;
            });
        },
        [onAmountChange]
    );

    const handleAmountKeyDown = useCallback(
        (e: KeyboardEvent<HTMLInputElement>) => {
            if ((isTouch && numpadOpen) || e.ctrlKey || e.metaKey || e.altKey) return;
            if (e.key === "+" || e.key === "-" || e.key === "=") {
                e.preventDefault();
                handleNumpadKey(e.key);
                return;
            }
            if (calcState.operator !== null) {
                if (e.key >= "0" && e.key <= "9") {
                    e.preventDefault();
                    handleNumpadKey(e.key as CalcKey);
                    return;
                }
                if (e.key === "Backspace") {
                    e.preventDefault();
                    handleNumpadKey("backspace");
                }
            }
        },
        [isTouch, numpadOpen, calcState.operator, handleNumpadKey]
    );

    const handleAmountTextChange = useCallback(
        (raw: string) => {
            if (/[+-]/.test(raw)) {
                const parsed = parseCalcExpression(raw);
                if (parsed) {
                    setCalcState(parsed);
                    const val = calcPreviewValue(parsed);
                    const nextStr = val > 0 ? String(val) : "";
                    if (nextStr !== amountRef.current) {
                        lastEmitted.current = nextStr;
                        onAmountChange(nextStr);
                    }
                    return;
                }
            }
            onAmountChange(raw.replace(/\D/g, ""));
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
        handleAmountKeyDown,
        handleAmountTextChange,
        commitBeforeSubmit,
    };
}
