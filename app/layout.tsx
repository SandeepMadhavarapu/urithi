import type { Metadata } from "next";
import "./globals.css";
import "../styles/fonts.css";
import { I18nProvider } from "@/lib/i18n";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";

// Rendered per request so the CSP nonce from middleware.ts reaches every inline script.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Urithi — Claim a loved one's M-PESA money (Prototype)",
  description:
    "Independent prototype that walks Kenyan families through claiming a deceased relative's M-PESA funds — the right documents, the right office, before the 2-year UFAA deadline.",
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
        </I18nProvider>
      </body>
    </html>
  );
}
