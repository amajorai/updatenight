import { RootProvider } from "fumadocs-ui/provider/next";
import type { Metadata } from "next";

import { docsSiteUrl } from "@/lib/shared";

import "./global.css";

export const metadata: Metadata = {
  metadataBase: new URL(docsSiteUrl),
};

export default function Layout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="flex min-h-screen flex-col font-sans">
        <RootProvider>{children}</RootProvider>
      </body>
    </html>
  );
}
