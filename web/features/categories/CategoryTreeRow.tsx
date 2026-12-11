"use client";
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Plus } from "lucide-react";
import { CatIcon } from "../../components/ui";
import { type CategoryNode, MAX_CATEGORY_DEPTH, descendantIds } from "../../lib/categoryTree";
import { type Budget, type Category, compactMoney } from "../../lib/domain";
import { NATURE_LABELS } from "../../lib/planTypes";
import {
    type CategoryStat,
    categoryBudgetBar,
    categoryCycleDelta,
    categoryRowMeta,
    categorySharePercent,
    rollupStat,
} from "./categoryStats";

type CategoryTreeRowProps = {
    node: CategoryNode;
    index: number;
    siblingCount: number;
    kind: Category["kind"];
    kindTotal: number;
    categories: Category[];
    kidsMap: Map<string, Category[]>;
    stats: Map<string, CategoryStat>;
    budgetByCat: Map<string, Budget>;
    prevByCat: Map<string, number> | null;
    needle: string;
    collapsed: Set<string>;
    managing: boolean;
    matches: (n: CategoryNode) => boolean;
    onToggle: (id: string) => void;
    onSelect: (c: Category) => void;
    onAddChild: (parentId: string) => void;
    onMove: (node: CategoryNode, dir: -1 | 1) => void;
};

function budgetBarClass(status: Budget["status"]): string {
    if (status === "over") return "cat-tree-bar-over";
    if (status === "warning") return "cat-tree-bar-warn";
    if (status === "safe") return "cat-tree-bar-safe";
    return "cat-tree-bar-neutral";
}

/** Single category tree row (recursive) with thin budget/share progress bar and cycle-over-cycle delta. */
export function CategoryTreeRow(props: CategoryTreeRowProps) {
    const {
        node,
        index,
        siblingCount,
        kind,
        kindTotal,
        categories,
        kidsMap,
        stats,
        budgetByCat,
        prevByCat,
        needle,
        collapsed,
        managing,
        matches,
        onToggle,
        onSelect,
        onAddChild,
        onMove,
    } = props;

    if (!matches(node)) return null;

    const stat = rollupStat(node.id, stats, descendantIds(categories, node.id, kidsMap));
    const open = needle ? true : !collapsed.has(node.id);
    const budget = budgetByCat.get(node.id);
    const meta = categoryRowMeta({
        count: stat.count,
        budgetAmount: budget?.amount,
        natureLabel: node.nature ? NATURE_LABELS[node.nature] : undefined,
        archived: node.archived,
    });

    let barPercent = 0;
    let barToneClass = "cat-tree-bar-neutral";
    if (stat.amount > 0) {
        if (budget) {
            const bar = categoryBudgetBar(budget);
            barPercent = bar.percent;
            barToneClass = budgetBarClass(bar.status);
        } else {
            barPercent = categorySharePercent(stat.amount, kindTotal);
            barToneClass = "cat-tree-bar-neutral";
        }
    }

    const prevAmount = prevByCat ? (prevByCat.get(node.id) ?? 0) : undefined;
    const delta = categoryCycleDelta(stat.amount, prevAmount, kind);

    return (
        <li className={"cat-tree-item depth-" + node.depth}>
            <div className="cat-tree-row" style={{ paddingLeft: 6 + node.depth * 16 }}>
                {node.children.length ? (
                    <button
                        type="button"
                        className="icon-btn sm-icon"
                        aria-label={open ? "Lipat" : "Buka"}
                        onClick={() => onToggle(node.id)}
                    >
                        {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                    </button>
                ) : (
                    <span className="cat-tree-spacer" />
                )}
                <button type="button" className="cat-tree-main" onClick={() => onSelect(node)}>
                    <CatIcon name={node.name} icon={node.icon} size={16} squircle />
                    <span className="cat-tree-copy">
                        <strong>{node.name}</strong>
                        {meta.length > 0 && <small className="muted">{meta.join(" · ")}</small>}
                        {stat.amount > 0 && (
                            <span className="cat-tree-bar" aria-hidden="true">
                                <span
                                    className={`cat-tree-bar-fill ${barToneClass}`}
                                    style={{ width: `${barPercent}%` }}
                                />
                            </span>
                        )}
                    </span>
                    {(stat.amount !== 0 || delta !== null) && (
                        <span className="cat-tree-nums">
                            <span className={"cat-tree-amount" + (kind === "income" ? " income" : "")}>
                                {stat.amount ? compactMoney(stat.amount) : ""}
                            </span>
                            {delta && (
                                <small className={`cat-tree-delta cat-tree-delta-${delta.tone}`}>
                                    {delta.label}
                                </small>
                            )}
                        </span>
                    )}
                </button>
                {managing && (
                    <span className="cat-tree-actions">
                        {node.depth + 1 < MAX_CATEGORY_DEPTH && !node.archived && (
                            <button
                                type="button"
                                className="icon-btn sm-icon"
                                aria-label={`Tambah subkategori di ${node.name}`}
                                onClick={() => onAddChild(node.id)}
                            >
                                <Plus size={14} />
                            </button>
                        )}
                        <button
                            type="button"
                            className="icon-btn sm-icon"
                            aria-label="Naikkan"
                            disabled={index === 0}
                            onClick={() => onMove(node, -1)}
                        >
                            <ArrowUp size={14} />
                        </button>
                        <button
                            type="button"
                            className="icon-btn sm-icon"
                            aria-label="Turunkan"
                            disabled={index === siblingCount - 1}
                            onClick={() => onMove(node, 1)}
                        >
                            <ArrowDown size={14} />
                        </button>
                    </span>
                )}
            </div>
            {open && node.children.length > 0 && (
                <ul className="cat-tree">
                    {node.children.map((child, childIdx) => (
                        <CategoryTreeRow
                            key={child.id}
                            {...props}
                            node={child}
                            index={childIdx}
                            siblingCount={node.children.length}
                        />
                    ))}
                </ul>
            )}
        </li>
    );
}
