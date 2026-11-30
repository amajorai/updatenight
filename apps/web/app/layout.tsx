import { Toaster } from "@updatenight/ui/components/sonner";
import { GeistSans } from "geist/font/sans";
import type { Metadata, Viewport } from "next";

import "./globals.css";

export const dynamic = "force-dynamic";

import AdminSidebar from "@/src/components/admin-sidebar";
import BottomNav from "@/src/components/bottom-nav";
import Footer from "@/src/components/footer";
import { FooterGate } from "@/src/components/footer-gate";
import Header from "@/src/components/header";
import { ReferralRoot } from "@/src/components/referral/referral-root";
import { isOfflineSwitchedOff, OFFLINE_SWITCH } from "@/src/lib/offline/config";
import { SITE_URL } from "@/src/lib/site";
import { Providers } from "./providers";

export const metadata: Metadata = {
	metadataBase: new URL(SITE_URL),
	title: {
		default: "Update Night: AI tools, skills, MCP servers and components",
		template: "%s | Update Night",
	},
	description:
		"The AI development directory. Discover, save, and track tools, agent skills, and MCP servers.",
	openGraph: {
		type: "website",
		siteName: "Update Night",
		url: "/",
		title: "Update Night: AI tools, skills, MCP servers and components",
		description:
			"The AI development directory. Discover, save, and track tools, agent skills, and MCP servers.",
		images: [{ url: "/og", width: 1200, height: 630, alt: "Update Night" }],
	},
	twitter: {
		card: "summary_large_image",
		title: "Update Night: AI tools, skills, MCP servers and components",
		description:
			"The AI development directory. Discover, save, and track tools, agent skills, and MCP servers.",
		images: ["/og"],
	},
	icons: {
		icon: [
			{ url: "/favicon-96x96.png", sizes: "96x96", type: "image/png" },
			{ url: "/favicon.svg", type: "image/svg+xml" },
			{ url: "/favicon.ico", rel: "shortcut icon" },
		],
		apple: { url: "/apple-touch-icon.png", sizes: "180x180" },
	},
	manifest: "/site.webmanifest",
	other: {
		"apple-mobile-web-app-title": "Update Night",
	},
};

// The browser bar takes the colour of the page surface in each scheme.
export const viewport: Viewport = {
	themeColor: [
		{ media: "(prefers-color-scheme: light)", color: "#f5f5f5" },
		{ media: "(prefers-color-scheme: dark)", color: "#0a0a0a" },
	],
};

/**
 * The kill switch of offline support. It is read by name when the page is
 * rendered, so setting NEXT_PUBLIC_OFFLINE=0 on the running server is enough;
 * the value that was set at build time is the fallback.
 */
function isOfflineEnabled(): boolean {
	const value = process.env[OFFLINE_SWITCH] ?? process.env.NEXT_PUBLIC_OFFLINE;
	return !isOfflineSwitchedOff(value);
}

export default function RootLayout({
	children,
	modal,
}: {
	children: React.ReactNode;
	modal: React.ReactNode;
}) {
	return (
		<html className={GeistSans.variable} lang="en" suppressHydrationWarning>
			<body className="bg-muted text-foreground antialiased dark:bg-background">
				<Providers offlineEnabled={isOfflineEnabled()}>
					<div className="flex h-svh flex-col">
						<ReferralRoot />
						<Header />
						<div className="flex flex-1 flex-col overflow-hidden px-2 sm:pb-2">
							<div className="flex min-h-0 flex-1 gap-2">
								<AdminSidebar />
								<div className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-foreground/[0.06] bg-background dark:bg-foreground/[0.02]">
									<main className="flex w-full flex-1 flex-col overflow-y-auto">
										{children}
										<FooterGate>
											<Footer />
										</FooterGate>
									</main>
								</div>
							</div>
							<BottomNav />
						</div>
					</div>
					{modal}
					<Toaster />
				</Providers>
			</body>
		</html>
	);
}
