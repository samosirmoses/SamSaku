export type FormActionSlot = "destructive" | "secondary" | "primary";

export interface FormActionDescriptor {
    id: string;
    slot: FormActionSlot;
    label: string;
    type?: "button" | "submit";
    variant?: "default" | "primary" | "danger";
    disabled?: boolean;
    busy?: boolean;
}

export interface BusyButtonState {
    label: string;
    disabled: boolean;
    ariaBusy: true | undefined;
    showSpinner: boolean;
}

const SLOT_RANK: Record<FormActionSlot, number> = {
    destructive: 0,
    secondary: 1,
    primary: 2,
};

/**
 * Urutkan aksi footer secara stabil sesuai UI_UX_RULES §10:
 * destruktif di kiri → sekunder → aksi utama paling kanan.
 */
export function orderFormActions<T extends { slot: FormActionSlot }>(actions: readonly T[]): T[] {
    return actions
        .map((item, index) => ({ item, index }))
        .sort((a, b) => {
            const diff = SLOT_RANK[a.item.slot] - SLOT_RANK[b.item.slot];
            return diff !== 0 ? diff : a.index - b.index;
        })
        .map(({ item }) => item);
}

/**
 * Pisahkan aksi menjadi grup kiri (destruktif) dan grup kanan (sekunder → utama).
 */
export function splitFormActions<T extends { slot: FormActionSlot }>(
    actions: readonly T[],
): { leading: T[]; trailing: T[] } {
    const ordered = orderFormActions(actions);
    const leading: T[] = [];
    const trailing: T[] = [];
    for (const action of ordered) {
        if (action.slot === "destructive") {
            leading.push(action);
        } else {
            trailing.push(action);
        }
    }
    return { leading, trailing };
}

/**
 * Hitung atribut tombol saat busy agar label tetap stabil (tidak berganti jadi "Menyimpan…"),
 * tombol dinonaktifkan, dan diberi aria-busy + indikator spinner.
 */
export function getBusyButtonState(label: string, busy: boolean, disabled = false): BusyButtonState {
    return {
        label,
        disabled: Boolean(busy || disabled),
        ariaBusy: busy ? true : undefined,
        showSpinner: Boolean(busy),
    };
}
