import type { Metadata, Viewport } from "next";
import "./globals.css";
import "../styles/fonts.css";
import { I18nProvider } from "@/lib/i18n";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { ServiceWorker } from "@/components/ServiceWorker";
import { AkpGuide } from "@/components/akp/AkpGuide";
import { SITE_URL } from "@/lib/site-url";

// Rendered per request so the CSP nonce from middleware.ts reaches every inline script.
export const dynamic = "force-dynamic";

const DESCRIPTION =
  "Free, independent guide for Kenyan families claiming a deceased relative's M-PESA money: the right documents, the right office, before the 2-year UFAA deadline.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "Urithi — Claim a loved one's M-PESA money",
  description: DESCRIPTION,
  applicationName: "Urithi",
  appleWebApp: { capable: true, title: "Urithi", statusBarStyle: "black-translucent" },
  openGraph: {
    type: "website",
    siteName: "Urithi",
    title: "Urithi — claim a loved one's M-PESA money, step by step",
    description: DESCRIPTION,
    locale: "en_KE",
  },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  themeColor: "#0e0c0a",
  colorScheme: "dark",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen flex flex-col antialiased">
        <I18nProvider>
          <Header />
          <main className="flex-1 mx-auto w-full max-w-5xl px-4 py-6 sm:py-10">
            {children}
          </main>
          <Footer />
          <ServiceWorker />
          <AkpGuide />
        </I18nProvider>
      </body>
    </html>
  );
}
