import { createClient } from "@/lib/supabase/server";
import type { Metadata } from "next";
import "./globals.css";
import "./visual-polish.css";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";

export const metadata: Metadata = {
  title: "HolyHub",
  description: "Connect. Discover. Grow.",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  await createClient();
  return (
    <html lang="en">
      <body>
        <SiteHeader />
        <main className="page-shell">{children}</main>
        <SiteFooter />
      </body>
    </html>
  );
}
