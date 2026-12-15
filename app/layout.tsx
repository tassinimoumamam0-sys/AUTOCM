import type { Metadata, Viewport } from "next";
import "./globals.css";
import { getLocale } from "@/lib/i18n";
import { PwaRegister } from "@/components/pwa";

export const metadata: Metadata = {
  title: {
    default: "AutoCM — Community manager IA autonome",
    template: "%s · AutoCM",
  },
  description:
    "AutoCM génère, planifie et publie vos contenus sur Facebook, Instagram, X, LinkedIn et TikTok, puis répond à vos commentaires dans le ton de votre marque.",
  applicationName: "AutoCM",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "AutoCM",
  },
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
  },
  openGraph: {
    title: "AutoCM — Votre présence sociale en pilote automatique",
    description: "Un community manager IA qui travaille pendant que vous dormez.",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#0b1220",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale}>
      <body>
        {children}
        <PwaRegister />
      </body>
    </html>
  );
}
