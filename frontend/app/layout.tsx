import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { SiteHeader } from "@/components/layout/site-header";
import { SiteFooter } from "@/components/layout/site-footer";

export const metadata: Metadata = {
  title: { default: "Certificate Registry", template: "%s · Certificate Registry" },
  description:
    "Check whether the exact bytes of a document are registered on the Sepolia test network. Your file is hashed in your browser and never uploaded.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="flex min-h-screen flex-col antialiased">
        <SiteHeader />
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-10 animate-fade-in">{children}</main>
        <SiteFooter />
      </body>
    </html>
  );
}
