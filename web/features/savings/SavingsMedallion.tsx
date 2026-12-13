"use client";
import { useId } from "react";
import { GuillocheRosette } from "../../components/ui/Guilloche";

/**
 * Medali progres Tabungan: roset guilloche emas pudar, lalu bagian yang sudah terkumpul "dicetak" dengan
 * tinta pine searah jarum jam dari atas. Satu-satunya elemen dekoratif besar di halaman ini.
 */
export function SavingsMedallion({ pct, caption = "tercapai" }: { pct: number; caption?: string }) {
    const uid = useId().replace(/:/g, "");
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    const rosetteId = `rosette-${uid}`;
    const maskId = `ink-${uid}`;
    return (
        <figure className="savings-medallion" role="img" aria-label={`${clamped}% dari total target terkumpul`}>
            <svg viewBox="0 0 120 120" aria-hidden="true">
                <defs>
                    <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="120" height="120">
                        <circle
                            className="dial-arc"
                            cx="60"
                            cy="60"
                            r="30"
                            fill="none"
                            stroke="white"
                            strokeWidth="60"
                            pathLength={100}
                            strokeDasharray="100 100"
                            style={{ strokeDashoffset: 100 - clamped }}
                            transform="rotate(-90 60 60)"
                        />
                    </mask>
                </defs>
                <g className="medallion-base">
                    <GuillocheRosette id={rosetteId} />
                </g>
                <use href={`#${rosetteId}`} className="medallion-ink" mask={`url(#${maskId})`} />
                <circle className="medallion-track" cx="60" cy="60" r="57.5" fill="none" />
                <circle
                    className="medallion-arc dial-arc"
                    cx="60"
                    cy="60"
                    r="57.5"
                    fill="none"
                    pathLength={100}
                    strokeDasharray="100 100"
                    style={{ strokeDashoffset: 100 - clamped }}
                    transform="rotate(-90 60 60)"
                />
            </svg>
            <figcaption>
                <strong>{clamped}%</strong>
                <small>{caption}</small>
            </figcaption>
        </figure>
    );
}
