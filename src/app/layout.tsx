import type { Metadata } from "next";
import { AppHeader } from "@/components/app-header";
import { DICTIONARIES } from "@/lib/i18n";
import "./globals.css";

function resolveMetadataBase(): URL {
  const candidates = [
    process.env.NEXT_PUBLIC_SITE_URL?.trim(),
    process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim(),
    process.env.VERCEL_URL?.trim(),
  ];

  for (const raw of candidates) {
    if (!raw) continue;
    const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    try {
      return new URL(normalized);
    } catch {
      // Skip malformed environment URL and fall through
    }
  }

  return new URL("http://localhost:3000");
}

export const metadata: Metadata = {
  metadataBase: resolveMetadataBase(),
  applicationName: "Tin Pay",
  title: DICTIONARIES.vi.meta.title,
  description: DICTIONARIES.vi.meta.description,
  openGraph: {
    type: "website",
    locale: "vi_VN",
    url: "/",
    siteName: "Tin Pay",
    title: DICTIONARIES.vi.meta.title,
    description: DICTIONARIES.vi.meta.description,
  },
  twitter: {
    card: "summary_large_image",
    title: DICTIONARIES.vi.meta.title,
    description: DICTIONARIES.vi.meta.description,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi">
      <body className="min-h-screen antialiased">
        <AppHeader />
        <main className="mx-auto w-full max-w-[1640px] px-4 py-5 sm:px-6 lg:px-8">
          {children}
        </main>
      </body>
    </html>
  );
}
