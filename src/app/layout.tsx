import type { Metadata } from "next";
import { AppHeader } from "@/components/app-header";
import { DICTIONARIES } from "@/lib/i18n";
import "./globals.css";

export const metadata: Metadata = {
  title: DICTIONARIES.vi.meta.title,
  description: DICTIONARIES.vi.meta.description,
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
