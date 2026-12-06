/**
 * Realtime fan-out for panels that fetch their own data outside GET /v1/bootstrap.
 * useRealtimeSync receives a server push → publishRealtime() → every subscribed panel whose
 * topic matches refetches. Kept framework-free so it is unit-testable under node --test.
 */
import { generateUUID } from "./format";

export type RealtimeTopic =
    | "ledger"
    | "transactions"
    | "reviews"
    | "accounts"
    | "valuations"
    | "categories"
    | "budgets"
    | "bills"
    | "goals"
    | "schemes"
    | "merchants"
    | "imports"
    | "settings"
    | "profile"
    | "users";

export type RealtimeMessage = { event: string; message?: string; origin?: string; seq?: number };

/** Per-tab id sent as X-Client-Id so the server can tag pushes caused by this very tab. */
export const CLIENT_ID: string = `tab-${generateUUID().replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40)}`;

const ALL_LEDGER: RealtimeTopic[] = [
    "ledger",
    "transactions",
    "reviews",
    "accounts",
    "valuations",
    "categories",
    "budgets",
    "bills",
    "goals",
    "schemes",
    "merchants",
    "imports",
    "settings",
];

const PREFIX_TOPICS: Record<string, RealtimeTopic[]> = {
    transaction: ["ledger", "transactions", "accounts", "budgets", "goals"],
    review: ["ledger", "reviews", "transactions", "accounts"],
    event: ["ledger", "reviews"],
    telegram: ["ledger", "reviews", "transactions", "accounts", "budgets"],
    receipt: ["ledger", "reviews", "transactions", "accounts"],
    account: ["ledger", "accounts", "transactions"],
    asset: ["ledger", "accounts", "valuations"],
    category: ["ledger", "categories", "transactions", "budgets"],
    budget: ["ledger", "budgets"],
    bill: ["ledger", "bills", "transactions", "accounts"],
    goal: ["ledger", "goals", "accounts"],
    scheme: ["ledger", "schemes", "goals", "budgets", "accounts"],
    merchant: ["ledger", "merchants"],
    import: ["ledger", "imports", "transactions", "reviews", "accounts"],
    settings: ["ledger", "settings"],
    profile: ["profile"],
    users: ["users"],
    data: ALL_LEDGER,
};

/** Map a backend event name such as "bill:paid" to the data domains it invalidates. Unknown → everything. */
export function topicsForEvent(event?: string): RealtimeTopic[] {
    const prefix = (event || "").split(":", 1)[0];
    return PREFIX_TOPICS[prefix] || ALL_LEDGER;
}

/** True when the push needs a fresh GET /v1/bootstrap (anything touching ledger data). */
export function needsBootstrap(event?: string): boolean {
    return topicsForEvent(event).includes("ledger");
}

/** True when the push came from a mutation made in this same tab (toast already shown locally). */
export function isOwnEcho(msg: { origin?: string } | undefined, clientId: string = CLIENT_ID): boolean {
    return Boolean(msg?.origin) && msg?.origin === clientId;
}

type Listener = (msg: RealtimeMessage, topics: RealtimeTopic[]) => void;
const listeners = new Set<Listener>();

export function subscribeRealtime(listener: Listener): () => void {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

export function publishRealtime(msg: RealtimeMessage): void {
    const topics = topicsForEvent(msg.event);
    for (const listener of Array.from(listeners)) {
        try {
            listener(msg, topics);
        } catch {
            // A failing panel must never break fan-out to the others.
        }
    }
}

/** Reconnect reconciliation: tell every panel to refetch (pushes may have been missed). */
export function publishResync(): void {
    publishRealtime({ event: "data:resync" });
}
