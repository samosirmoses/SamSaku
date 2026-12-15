import type { Metadata, Viewport } from "next";
import "@fontsource/dm-sans/400.css";
import "@fontsource/dm-sans/500.css";
import "@fontsource/dm-sans/600.css";
import "@fontsource/dm-sans/700.css";
import "./globals.css";
import { MotionProvider } from "../components/ui/MotionProvider";

export const metadata: Metadata = {
    title: "SamSaku – Keuangan pribadi",
    description: "Ringkasan, transaksi, dan laporan keuangan pribadi.",
    manifest: "/manifest.webmanifest",
    icons: {
        icon: "/icon.svg",
        apple: "/icon-192.png",
    },
    appleWebApp: {
        capable: true,
        statusBarStyle: "default",
        title: "SamSaku",
    },
};

export const viewport: Viewport = {
    themeColor: [
        { media: "(prefers-color-scheme: light)", color: "#f7f5f0" },
        { media: "(prefers-color-scheme: dark)", color: "#0c1412" },
    ],
    width: "device-width",
    initialScale: 1,
    viewportFit: "cover",
};

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("samsaku-theme");if(t==="dark"||(!t&&window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches)){document.documentElement.setAttribute("data-theme","dark");}var p=localStorage.getItem("samsaku-privacy");if(p==="1"||p==="true"){document.documentElement.setAttribute("data-privacy","hidden");}}catch(e){}})();`;

export default function Layout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    return (
        <html lang="id" suppressHydrationWarning>
            <head>
                <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
            </head>
            <body>
                <a href="#main-content" className="skip-link">
                    Lewati ke konten utama
                </a>
                <MotionProvider>{children}</MotionProvider>
            </body>
        </html>
    );
}
