"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { MotionConfig } from "framer-motion";
import { TopDockNav, BottomNav } from "./nav";
import { useGameStore } from "@/store/gameStore";

export function AppShell({ children }: { children: React.ReactNode }) {
  const theme = useGameStore((s) => s.theme);
  const locale = useGameStore((s) => s.locale);
  const pathname = usePathname();

  // Apply the active theme to the root <html data-theme="…"> so the Tailwind
  // `@theme` utility tokens (bg-*, text-*, border-*, ring-*) re-theme app-wide.
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);

  const isAuthPage = pathname === "/login";
  const isMatchPage = pathname === "/match";
  const isSetupPage = pathname === "/setup";
  const session = useGameStore((s) => s.session);
  const hasFrames = useGameStore((s) => s.frames.length > 0);
  const isLiveMatch = isMatchPage && session?.status === "live" && hasFrames;
  const hideBottomNav = isLiveMatch || isSetupPage;

  if (isAuthPage) {
    return (
      <div className="relative flex min-h-screen bg-background text-foreground">
        <main className="relative z-10 w-full min-w-0 flex-1 px-4 py-8">
          <div className="mx-auto w-full max-w-5xl xl:max-w-6xl 2xl:max-w-7xl">{children}</div>
        </main>
      </div>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
    <div
      className={
        isLiveMatch
          ? "relative flex h-[100dvh] max-h-[100dvh] flex-col bg-background text-foreground antialiased selection:bg-primary/20 overflow-hidden"
          : "relative flex min-h-screen flex-col bg-background text-foreground antialiased selection:bg-primary/20"
      }
    >
      <TopDockNav focused={hideBottomNav} />
      <main
        className={
          isLiveMatch
            ? "relative z-10 w-full min-w-0 flex-1 px-2 sm:px-4 pt-1 sm:pt-2 pb-1 sm:pb-2 flex flex-col min-h-0 overflow-hidden"
            : isSetupPage
              ? "relative z-10 w-full min-w-0 flex-1 px-3 pt-5 pb-6 sm:px-6 sm:pt-8 sm:pb-8"
              : "relative z-10 w-full min-w-0 flex-1 px-3 pt-4 pb-[calc(5rem+env(safe-area-inset-bottom))] sm:px-6 sm:pt-7 md:pb-12"
        }
      >
        <div
          className={
            isLiveMatch
              ? "mx-auto w-full max-w-5xl md:max-w-6xl xl:max-w-6xl 2xl:max-w-7xl h-full flex flex-col min-h-0"
              : "mx-auto w-full max-w-5xl md:max-w-6xl xl:max-w-6xl 2xl:max-w-7xl"
          }
        >
          {children}
        </div>
      </main>
      {!hideBottomNav && <BottomNav />}
    </div>
    </MotionConfig>
  );
}
