import type { Metadata, Viewport } from "next";
import "./globals.css";

import BottomNav from "@/components/layout/BottomNav";
import NetworkStatusBanner from "@/components/layout/NetworkStatusBanner";
import LiveInvitationListener from "@/components/live/LiveInvitationListener";
import { MoshiPreferencesProvider } from "@/components/providers/MoshiPreferencesProvider";
import { MoshiSettingsProvider } from "@/components/providers/MoshiSettingsProvider";

export const metadata: Metadata = {
  title: "Moshi – Soft Social Commerce",
  description:
    "La plateforme de live shopping immersive et sociale.",
  applicationName: "Moshi",
  appleWebApp: {
    capable: true,
    title: "Moshi",
    statusBarStyle: "default",
  },
  icons: {
    icon: [
      {
        url: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        url: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
    apple: [
      {
        url: "/icons/apple-touch-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  },
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = {
  themeColor: "#F8F5FF",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({
  children,
  modal,
}: {
  children: React.ReactNode;
  modal: React.ReactNode;
}) {
  return (
    <html lang="fr" dir="ltr">
      <body className="min-h-[100dvh] bg-moshi-bg text-moshi-text antialiased">
        <MoshiPreferencesProvider>
          <MoshiSettingsProvider>
            <NetworkStatusBanner />
            <div className="pb-[calc(88px+env(safe-area-inset-bottom))]">
              {children}
            </div>

            {modal}

            <LiveInvitationListener />

            <BottomNav />
          </MoshiSettingsProvider>
        </MoshiPreferencesProvider>
      </body>
    </html>
  );
}