import type { Metadata } from "next";
import Image from "next/image";
import { Bricolage_Grotesque, Geist_Mono, Instrument_Serif } from "next/font/google";
import type { ReactNode } from "react";
import { AuthProvider } from "@/components/AuthProvider";
import FooterPrivacyLink from "@/components/FooterPrivacyLink";
import SiteHeader from "@/components/SiteHeader";
import { isLocalModeEnabled } from "@/lib/local/config";
import "./globals.css";

const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  axes: ["wdth"],
  variable: "--font-bricolage",
  display: "swap",
});

const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  style: ["normal", "italic"],
  weight: "400",
  variable: "--font-instrument-serif",
  display: "swap",
});

const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
  display: "swap",
});

const siteDescription =
  "Set up a gift exchange in two minutes. Everyone adds a wishlist and unlocks only their own match in the browser. The host runs the draw without seeing who drew whom.";

export const metadata: Metadata = {
  title: "Sealed Santa",
  description: siteDescription,
  openGraph: {
    title: "Sealed Santa",
    description: siteDescription,
    type: "website",
    siteName: "Sealed Santa",
  },
  twitter: {
    card: "summary",
    title: "Sealed Santa",
    description: siteDescription,
  },
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html
      lang="en"
      className={`${bricolage.variable} ${instrumentSerif.variable} ${geistMono.variable} h-full`}
    >
      <body className="flex min-h-full flex-col font-sans text-ink antialiased">
        <AuthProvider>
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-50 focus:rounded-sm focus:border focus:border-ink focus:bg-paper focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-ink"
          >
            Skip to content
          </a>
          {isLocalModeEnabled() ? (
            <p className="border-b border-vermilion/30 bg-vermilion-soft px-5 py-2 text-center font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-vermilion-deep">
              Local demo · accounts and exchanges reset when the server restarts
            </p>
          ) : null}
          <SiteHeader />
          <main id="main-content" className="flex-1">
            {children}
          </main>
          <footer className="border-t border-ink bg-ink text-paper">
            <div className="mx-auto flex max-w-6xl flex-col gap-5 px-5 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-8">
              <div className="flex items-center gap-3">
                <Image
                  src="/sealed-santa-logo.webp"
                  alt=""
                  width={512}
                  height={512}
                  sizes="56px"
                  className="h-12 w-12 shrink-0 rounded-full sm:h-14 sm:w-14"
                />
                <div>
                  <p className="font-display text-lg font-bold leading-tight tracking-tight text-paper">
                    Sealed Santa
                  </p>
                  <p className="mt-0.5 text-sm text-paper/70">
                    Built for WeMakeDevs x AWS Winter Hacks.
                  </p>
                </div>
              </div>
              <FooterPrivacyLink />
            </div>
          </footer>
        </AuthProvider>
      </body>
    </html>
  );
}
