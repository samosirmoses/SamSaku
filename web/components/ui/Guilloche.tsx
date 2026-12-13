"use client";

/**
 * Aset visual SamSaku: roset guilloche, pola garis ukir seperti pada uang kertas dan buku tabungan.
 * Digambar dari rumus (tanpa file gambar), jadi warnanya ikut token tema lewat `currentColor`.
 */
const CENTER = 60;

function closedCurve(radius: (t: number) => number, steps = 220): string {
    let d = "";
    for (let i = 0; i <= steps; i++) {
        const t = (i / steps) * Math.PI * 2;
        const r = radius(t);
        d += `${i ? "L" : "M"}${(CENTER + r * Math.cos(t)).toFixed(1)} ${(CENTER + r * Math.sin(t)).toFixed(1)}`;
    }
    return d + "Z";
}

function buildRosette(): string[] {
    const paths: string[] = [];
    const outer = 8;
    for (let k = 0; k < outer; k++) {
        const p = (2 * Math.PI * k) / outer;
        paths.push(closedCurve(t => 44 + 6.5 * Math.sin(14 * t + p) + 2.5 * Math.sin(7 * t - p)));
    }
    const inner = 5;
    for (let k = 0; k < inner; k++) {
        const p = (2 * Math.PI * k) / inner;
        paths.push(closedCurve(t => 32.5 + 3.2 * Math.sin(21 * t + p)));
    }
    return paths;
}

let rosetteCache: string[] | null = null;

/** Path roset (viewBox 0 0 120 120, jari-jari luar ±53). Dihitung sekali lalu disimpan. */
export function rosettePaths(): string[] {
    if (!rosetteCache) rosetteCache = buildRosette();
    return rosetteCache;
}

export function GuillocheRosette({ id }: { id: string }) {
    return (
        <g id={id} fill="none" stroke="currentColor" strokeWidth={0.55}>
            {rosettePaths().map((d, i) => (
                <path key={i} d={d} />
            ))}
        </g>
    );
}
