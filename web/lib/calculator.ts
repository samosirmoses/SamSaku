/** Exact integer calculator state machine for Mobile Custom Numpad (zero floating-point). */
import { formatDots } from "./format";

export const MAX_CALC_AMOUNT = 9_000_000_000_000_000;

export type CalcOp = "+" | "-";
export type CalcKey =
    | "0"
    | "1"
    | "2"
    | "3"
    | "4"
    | "5"
    | "6"
    | "7"
    | "8"
    | "9"
    | "000"
    | "+"
    | "-"
    | "="
    | "backspace"
    | "clear";

export type CalcState = {
    current: string;
    accumulator: number | null;
    operator: CalcOp | null;
    freshOperand: boolean;
};

export function createCalcState(initialDigits = ""): CalcState {
    const clean = initialDigits.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
    return {
        current: clean,
        accumulator: null,
        operator: null,
        freshOperand: false,
    };
}

function clampInt(n: number): number {
    if (!Number.isFinite(n)) return 0;
    const rounded = Math.trunc(n);
    if (rounded < 0) return 0;
    if (rounded > MAX_CALC_AMOUNT) return MAX_CALC_AMOUNT;
    return rounded;
}

function applyOp(acc: number, op: CalcOp, rhs: number): number {
    if (op === "+") return Math.min(MAX_CALC_AMOUNT, acc + rhs);
    return Math.max(0, acc - rhs);
}

export function calcPreviewValue(state: CalcState): number {
    const rhs = state.current ? Number(state.current) : 0;
    if (state.operator === null || state.accumulator === null) {
        return clampInt(rhs);
    }
    if (state.freshOperand && !state.current) {
        return clampInt(state.accumulator);
    }
    return clampInt(applyOp(state.accumulator, state.operator, rhs));
}

export function calcExpressionLabel(state: CalcState): string {
    if (state.operator === null || state.accumulator === null) return "";
    const left = formatDots(state.accumulator);
    const sym = state.operator === "-" ? "−" : "+";
    if (state.freshOperand || !state.current) {
        return `${left} ${sym}`;
    }
    return `${left} ${sym} ${formatDots(state.current)}`;
}

export function calcCommit(state: CalcState): CalcState {
    const val = calcPreviewValue(state);
    return {
        current: val > 0 ? String(val) : "",
        accumulator: null,
        operator: null,
        freshOperand: false,
    };
}

export function calcPress(state: CalcState, key: CalcKey): CalcState {
    if (key === "clear") {
        return createCalcState("");
    }
    if (key === "=") {
        return calcCommit(state);
    }
    if (key === "+" || key === "-") {
        if (state.operator !== null && state.accumulator !== null) {
            if (state.freshOperand && !state.current) {
                return { ...state, operator: key };
            }
            const nextAcc = calcPreviewValue(state);
            return {
                current: "",
                accumulator: nextAcc,
                operator: key,
                freshOperand: true,
            };
        }
        const startVal = state.current ? clampInt(Number(state.current)) : 0;
        if (startVal <= 0) return state;
        return {
            current: "",
            accumulator: startVal,
            operator: key,
            freshOperand: true,
        };
    }
    if (key === "backspace") {
        if (state.current.length > 0) {
            const next = state.current.slice(0, -1);
            return { ...state, current: next, freshOperand: false };
        }
        if (state.operator !== null && state.accumulator !== null) {
            return {
                current: state.accumulator > 0 ? String(state.accumulator) : "",
                accumulator: null,
                operator: null,
                freshOperand: false,
            };
        }
        return state;
    }

    const base = state.freshOperand ? "" : state.current;
    if (key === "000") {
        if (!base || base === "0") return state;
        const nextStr = base + "000";
        if (nextStr.length > 16 || Number(nextStr) > MAX_CALC_AMOUNT) return state;
        return { ...state, current: nextStr, freshOperand: false };
    }

    const nextStr = base === "0" ? key : base + key;
    if (nextStr.length > 16 || Number(nextStr) > MAX_CALC_AMOUNT) return state;
    return {
        ...state,
        current: nextStr.replace(/^0+(?=\d)/, ""),
        freshOperand: false,
    };
}
