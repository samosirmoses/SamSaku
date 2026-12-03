"use client";
import { usePrivacy } from "../../hooks/usePrivacy";

export function Money({
    value,
    compact = false,
    prefix = "",
}: {
    value: number;
    compact?: boolean;
    prefix?: string;
}) {
    const { fmt, fmtCompact } = usePrivacy();
    return <>{prefix}{compact ? fmtCompact(value) : fmt(value)}</>;
}
