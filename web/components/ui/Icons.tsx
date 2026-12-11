"use client";
import type { CSSProperties } from "react";
import {
    Armchair,
    Baby,
    Banknote,
    BookOpen,
    Briefcase,
    CarFront,
    CircleDollarSign,
    Clapperboard,
    Coffee,
    Coins,
    CreditCard,
    Droplets,
    Dumbbell,
    Fuel,
    Gamepad2,
    Gift,
    GraduationCap,
    HeartHandshake,
    Home,
    Landmark,
    Music,
    ParkingCircle,
    PawPrint,
    Pill,
    Plane,
    ReceiptText,
    Repeat,
    ShieldCheck,
    Shirt,
    ShoppingBag,
    ShoppingCart,
    Smartphone,
    Sparkles,
    Stethoscope,
    Store,
    Tag,
    TrainFront,
    TrendingUp,
    Users,
    UtensilsCrossed,
    Wallet,
    Wifi,
    Wrench,
    Zap,
    type LucideIcon,
} from "lucide-react";
import { resolveCategoryIconSpec, resolveWalletBrand } from "../../lib/iconCatalog";

const ICON_MAP: Record<string, LucideIcon> = {
    food: UtensilsCrossed,
    coffee: Coffee,
    snack: Store,
    groceries: ShoppingCart,
    market: Store,
    shopping: ShoppingBag,
    fashion: Shirt,
    transport: CarFront,
    fuel: Fuel,
    parking: ParkingCircle,
    train: TrainFront,
    vehicle: Wrench,
    electricity: Zap,
    water: Droplets,
    wifi: Wifi,
    phone: Smartphone,
    subscription: Repeat,
    bills: ReceiptText,
    home: Home,
    furniture: Armchair,
    health: Stethoscope,
    medicine: Pill,
    fitness: Dumbbell,
    selfcare: Sparkles,
    education: GraduationCap,
    books: BookOpen,
    entertainment: Clapperboard,
    music: Music,
    gaming: Gamepad2,
    travel: Plane,
    family: Users,
    kids: Baby,
    pets: PawPrint,
    gift: Gift,
    charity: HeartHandshake,
    installment: CreditCard,
    insurance: ShieldCheck,
    fee: Tag,
    salary: Banknote,
    bonus: CircleDollarSign,
    freelance: Briefcase,
    investment: TrendingUp,
    default: Wallet,
};

export function CatIcon({
    name,
    icon,
    size = 18,
    squircle = false,
}: {
    name: string;
    icon?: string | null;
    size?: number;
    squircle?: boolean;
}) {
    const spec = resolveCategoryIconSpec(name, icon);
    const Icon = ICON_MAP[spec.key] || Wallet;
    if (!squircle) {
        return <Icon size={size} strokeWidth={1.85} />;
    }
    return (
        <span className={`cat-squircle tone-${spec.tone}`} aria-hidden="true">
            <Icon size={size} strokeWidth={1.85} />
        </span>
    );
}

export function WalletIcon({
    kind,
    name,
    size = 17,
    badge = false,
}: {
    kind?: string;
    name: string;
    size?: number;
    badge?: boolean;
}) {
    const brand = resolveWalletBrand(name, kind);
    if (badge) {
        return (
            <span
                className="wallet-brand-badge"
                style={
                    {
                        "--wallet-bg": brand.bg,
                        "--wallet-fg": brand.fg,
                        "--wallet-dark-bg": brand.darkBg,
                        "--wallet-dark-fg": brand.darkFg,
                    } as CSSProperties
                }
                aria-hidden="true"
            >
                {brand.code}
            </span>
        );
    }
    const Icon =
        kind === "bank" || /bca|bank|mandiri|bri|bni|jago|cimb|sea|blu|bsi/i.test(name)
            ? Landmark
            : kind === "cash" || /tunai|cash|kas/i.test(name)
              ? Coins
              : kind === "investment" || kind === "gold" || kind === "deposit" || kind === "asset"
                ? TrendingUp
                : Smartphone;
    return <Icon size={size} strokeWidth={1.85} />;
}
