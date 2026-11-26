import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans, Geist_Mono, Noto_Sans_Thai } from "next/font/google";
import "./globals.css";
import { AppShell } from "@/components/layout/app-shell";

const thai = Noto_Sans_Thai({
  subsets: ["thai"],
  variable: "--font-app-thai",
  display: "swap",
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-app-latin",
  display: "swap",
});

const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-app-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "MESNOOKER",
  description:
    "Premium snooker scoring and money settlement for Thai players. Point or ball count, live targets, minimal-transfer settlement, offline-ready PWA.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/assets/mascot/sticker_snooker_cue.png?v=3", type: "image/png" },
      { url: "/favicon.ico?v=3", sizes: "any" },
    ],
    shortcut: "/favicon.ico?v=3",
    apple: "/apple-touch-icon.png?v=3",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "MESNOOKER",
  },
  applicationName: "MESNOOKER",
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#101510",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="th"
      suppressHydrationWarning
      className={`${jakarta.variable} ${thai.variable} ${geistMono.variable}`}
    >
      <body className="min-h-[100dvh] bg-background font-sans text-foreground antialiased selection:bg-primary/20 selection:text-foreground">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
