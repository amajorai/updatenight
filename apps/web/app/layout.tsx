import { Toaster } from "@updatenight/ui/components/sonner";
import { GeistSans } from "geist/font/sans";
import type { Metadata, Viewport } from "next";
import { Instrument_Serif } from "next/font/google";
import Script from "next/script";

import "./globals.css";

// Display serif for page headlines only; the interface stays in Geist.
const displaySerif = Instrument_Serif({
	subsets: ["latin"],
	weight: "400",
	style: ["normal", "italic"],
	variable: "--font-display-serif",
	display: "swap",
});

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
		default: "Update Night: the social network for builders",
		template: "%s | Update Night",
	},
	description:
		"Update Night is the social network for builders. Discover cool projects and get discovered: share what you're building, find tools and stay up to date on AI.",
	openGraph: {
		type: "website",
		siteName: "Update Night",
		url: "/",
		title: "Update Night: the social network for builders",
		description:
			"Update Night is the social network for builders. Discover cool projects and get discovered: share what you're building, find tools and stay up to date on AI.",
		images: [{ url: "/og", width: 1200, height: 630, alt: "Update Night" }],
	},
	twitter: {
		card: "summary_large_image",
		title: "Update Night: the social network for builders",
		description:
			"Update Night is the social network for builders. Discover cool projects and get discovered: share what you're building, find tools and stay up to date on AI.",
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
		{ media: "(prefers-color-scheme: light)", color: "#ffffff" },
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
		<html
			className={`${GeistSans.variable} ${displaySerif.variable}`}
			lang="en"
			suppressHydrationWarning
		>
			<head>
				{process.env.NODE_ENV === "production" && (
					<Script
						data-domain="app.updatenight.com"
						defer
						src="https://data.amajor.ai/js/script.outbound-links.js"
						strategy="afterInteractive"
					/>
				)}
			</head>
			<body className="bg-background text-foreground antialiased">
				<Providers offlineEnabled={isOfflineEnabled()}>
					<div className="flex h-svh flex-col">
						<ReferralRoot />
						<div className="relative flex flex-1 flex-col overflow-hidden">
							{/* The header floats over the page, so content scrolls under
							    its progressive blur; the page starts below it (pt-16). */}
							<Header />
							<div className="flex min-h-0 flex-1 gap-2">
								<AdminSidebar />
								<div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-background">
									{/* Bottom room on phones for the floating tab bar. */}
									<main className="flex w-full flex-1 flex-col overflow-y-auto pt-16 pb-24 sm:pb-0">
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
