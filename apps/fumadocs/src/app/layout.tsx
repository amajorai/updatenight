import { RootProvider } from "fumadocs-ui/provider/next";
import { GeistSans } from "geist/font/sans";
import type { Metadata, Viewport } from "next";

import { DocsBottomNav } from "@/components/shell/docs-bottom-nav";
import { DocsFooter } from "@/components/shell/docs-footer";
import { DocsRail } from "@/components/shell/docs-rail";
import { appName, docsSiteUrl } from "@/lib/shared";
import { THEME_FROM_COOKIE_SCRIPT } from "@/lib/theme-cookie";

import "./global.css";

export const metadata: Metadata = {
  metadataBase: new URL(docsSiteUrl),
  // Titles read like the app's ("Page | Update Night"), with Docs named.
  title: {
    default: `${appName} Docs`,
    template: `%s | ${appName} Docs`,
  },
  description:
    "Guides and references for Update Night: the app, the CLI, the MCP server, the API and self-hosting.",
  // The app's icons (copied from apps/web/public), so the tab looks the same.
  icons: {
    icon: [
      { url: "/favicon-96x96.png", sizes: "96x96", type: "image/png" },
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon.ico", rel: "shortcut icon" },
    ],
    apple: { url: "/apple-touch-icon.png", sizes: "180x180" },
  },
  other: {
    "apple-mobile-web-app-title": appName,
  },
};

// The browser bar takes the colour of the page surface in each scheme, as in the app.
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0a" },
  ],
};

/*
 * The theme is the web app's: dark unless the visitor chose otherwise, and
 * the choice made in the app carries over. The app keeps it in a cookie for
 * every updatenight.com host (packages/ui/src/lib/theme-cookie.ts); the
 * script in <head> copies it into the storage that next-themes reads, before
 * the page paints. The docs have no theme switch of their own.
 */
export default function Layout({ children }: LayoutProps<"/">) {
  return (
    <html className={GeistSans.variable} lang="en" suppressHydrationWarning>
      <head>
        <script
          // biome-ignore lint/security/noDangerouslySetInnerHtml: a fixed script from our own source, run before next-themes reads the theme
          dangerouslySetInnerHTML={{ __html: THEME_FROM_COOKIE_SCRIPT }}
        />
      </head>
      <body className="bg-background text-foreground antialiased">
        {/* The app's theme setting: the "theme" key and the .dark class of
            next-themes, dark by default (apps/web/app/providers.tsx). */}
        <RootProvider
          theme={{
            attribute: "class",
            defaultTheme: "dark",
            disableTransitionOnChange: true,
            enableSystem: true,
          }}
        >
          {/* The app's shell: the rail and the page share one centred row at
              most 1440px wide, and the page never scrolls sideways. */}
          <div className="mx-auto flex min-h-svh w-full max-w-[1440px] overflow-x-clip">
            <DocsRail />
            <div className="flex min-w-0 flex-1 flex-col pb-24 lg:pb-0">
              {children}
              <DocsFooter />
            </div>
          </div>
          <DocsBottomNav />
        </RootProvider>
      </body>
    </html>
  );
}
