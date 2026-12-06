"use client";
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { CatIcon } from "../../../components/ui";
import { money } from "../../../lib/domain";
import type { HealthCategoryGroup } from "../../../lib/health";

/** Spending per top-level category (children rolled up), vs its 3-cycle average; tap to see sub-categories. */
export function CategoryGroupsCard({ groups }: { groups: HealthCategoryGroup[] }) {
    const [open, setOpen] = useState<string | null>(null);
    if (groups.length === 0) return null;
    return (
        <section className="card">
            <div className="section-title">
                <div>
                    <h2>Pengeluaran per kelompok kategori</h2>
                    <small className="muted">Subkategori digabung ke induknya · dibanding rata-rata 3 siklus</small>
                </div>
            </div>
            <div className="flat-list">
                {groups.map(g => {
                    const expanded = open === g.category_id;
                    const change = g.change_percent;
                    return (
                        <div key={g.category_id} className="flat-row">
                            <button
                                type="button"
                                className="health-group-row"
                                aria-expanded={expanded}
                                onClick={() => setOpen(expanded ? null : g.category_id)}
                                disabled={g.children.length === 0}
                            >
                                <CatIcon name={g.name} icon={g.icon} size={18} squircle />
                                <span className="health-group-copy">
                                    <strong>{g.name}</strong>
                                    <small className="muted">
                                        {g.share_percent}% belanja
                                        {g.budget ? ` · anggaran ${money(g.budget)}` : ""}
                                        {change !== null ? ` · ${change > 0 ? "+" : ""}${change}% vs rata-rata` : ""}
                                    </small>
                                </span>
                                <span className={`tabular ${change !== null && change >= 20 ? "warn" : ""}`}>
                                    {money(g.spent)}
                                </span>
                                {g.children.length > 0 && (
                                    <ChevronDown size={16} className={`health-chevron ${expanded ? "open" : ""}`} />
                                )}
                            </button>
                            {expanded && (
                                <div className="health-group-children">
                                    {g.children.map(c => (
                                        <div key={c.category_id} className="health-wf-row">
                                            <span className="muted">{c.name}</span>
                                            <span className="tabular">{money(c.spent)}</span>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
        </section>
    );
}
