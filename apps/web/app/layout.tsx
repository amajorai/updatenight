import { ScrollFades } from "@updatenight/ui/components/scroll-fade";
import { Toaster } from "@updatenight/ui/components/sonner";
import { GeistSans } from "geist/font/sans";
import type { Metadata, Viewport } from "next";
import { Instrument_Serif } from "next/font/google";
import { Suspense } from "react";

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
import { AgentLauncher } from "@/src/components/agent-popup/launcher";
import { AnalyticsScript } from "@/src/components/analytics-script";
import BottomNav from "@/src/components/bottom-nav";
import { PostHistoryHost } from "@/src/components/community/post-history/history-host";
import Footer from "@/src/components/footer";
import { FooterGate } from "@/src/components/footer-gate";
import { FreshBuild } from "@/src/components/fresh-build";
import Header from "@/src/components/header";
import { ReferralRoot } from "@/src/components/referral/referral-root";
import { ShellFrame } from "@/src/components/shell/shell-frame";
import { SiteRail } from "@/src/components/shell/site-rail";
import { SignUpEvents } from "@/src/components/sign-up-events";
import { TouchGestures } from "@/src/components/touch-gestures";
import { BUILD_ID } from "@/src/lib/fresh/build-id";
import { staleCodeGuardScript } from "@/src/lib/fresh/stale-code-guard";
import { isOfflineSwitchedOff, OFFLINE_SWITCH } from "@/src/lib/offline/config";
import { loadOpenNavPaths } from "@/src/lib/open-nav-data";
import { PageUnderDialogTracker } from "@/src/lib/page-under-dialog";
import { SITE_FEED_ALTERNATE } from "@/src/lib/seo/metadata";
import { hasSessionCookie } from "@/src/lib/shell-viewer";
import { SITE_HOST, SITE_URL } from "@/src/lib/site";
import { isLeaderboardOpen } from "@/src/lib/usage-server";
import { savedTimeZoneSetting } from "@/src/lib/viewer-time-zone";
import { Providers } from "./providers";

export const metadata: Metadata = {
	metadataBase: new URL(SITE_URL),
	title: {
		default: "Update Night: the social network for builders",
		template: "%s | Update Night",
	},
	description:
		"Update Night is the social network for builders. Show what you're building, see what others ship, find tools and stay up to date on AI.",
	openGraph: {
		type: "website",
		siteName: "Update Night",
		url: "/",
		title: "Update Night: the social network for builders",
		description:
			"Update Night is the social network for builders. Show what you're building, see what others ship, find tools and stay up to date on AI.",
		images: [{ url: "/og", width: 1200, height: 630, alt: "Update Night" }],
	},
	twitter: {
		card: "summary_large_image",
		title: "Update Night: the social network for builders",
		description:
			"Update Night is the social network for builders. Show what you're building, see what others ship, find tools and stay up to date on AI.",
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
	// Pages built with buildMetadata link the same feed in their own alternates.
	alternates: { types: SITE_FEED_ALTERNATE },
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

export default async function RootLayout({
	children,
	modal,
}: {
	children: React.ReactNode;
	modal: React.ReactNode;
}) {
	// Community sections with too few real entries, and the security incidents
	// while there are none, stay out of the nav.
	const [signedInHint, leaderboardOpen, communityOpen, timeZoneSetting] =
		await Promise.all([
			hasSessionCookie(),
			isLeaderboardOpen(),
			loadOpenNavPaths(),
			savedTimeZoneSetting(),
		]);
	return (
		<html
			className={`${GeistSans.variable} ${displaySerif.variable}`}
			lang="en"
			suppressHydrationWarning
		>
			<head>
				{/* First in the page: code of a build that is gone loads the page
				    again once (src/lib/fresh/stale-code-guard.ts). */}
				<script
					// biome-ignore lint/security/noDangerouslySetInnerHtml: our own code, the build id escaped
					dangerouslySetInnerHTML={{ __html: staleCodeGuardScript(BUILD_ID) }}
				/>
				{/* Never on a page whose address holds a reader's token. */}
				<AnalyticsScript domain={SITE_HOST} />
			</head>
			<body className="bg-background text-foreground antialiased">
				<Providers
					offlineEnabled={isOfflineEnabled()}
					timeZoneSetting={timeZoneSetting}
				>
					{/* Before the page: a page that says something as it opens is only
					    heard by a Toaster that listens already. */}
					<Toaster />
					<div className="flex h-svh flex-col">
						<ReferralRoot />
						<ShellFrame>
							{/* Only the admin has a header: it floats over the page, which
							    starts below it (pt-16). The site has the rail on the left
							    and, below 1024px, the tab bar at the foot. */}
							<Header />
							<div className="flex min-h-0 flex-1 gap-2">
								<AdminSidebar />
								<div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-background">
									{/* Bottom room for the tab bar where it shows: the site's under lg, the admin's under md.
									    The scrollbar keeps its room on short pages too, so the frame does not jump
									    sideways between pages. The page never scrolls sideways: wide rows such
									    as the carousels scroll inside themselves. A bare page has no tab bar,
									    so it only keeps clear of the phone's own edges, and no scrollbar room,
									    so its form is in the exact middle of the window. The page
									    itself gets no scroll fade (the header blurs over it); every
									    box that scrolls inside it does (ScrollFades). */}
									<main
										className="flex w-full flex-1 flex-col overflow-y-auto overflow-x-hidden pb-24 [scrollbar-gutter:stable] group-data-[shell=admin]/shell:pt-16 group-data-[shell=bare]/shell:pt-[env(safe-area-inset-top)] group-data-[shell=site]/shell:pt-[env(safe-area-inset-top)] group-data-[shell=bare]/shell:pb-[env(safe-area-inset-bottom)] group-data-[shell=admin]/shell:md:pb-0 group-data-[shell=site]/shell:lg:pb-0 group-data-[shell=bare]/shell:[scrollbar-gutter:auto]"
										data-scroll-fade-off
									>
										{/* The rail sits at the left edge of the window and hides
										    itself as on titan.tf: at rest it is a column of
										    icons, 64px and its gap to the edge (`--rail-pad`,
										    16px and 40px from 1700px). When it opens the page
										    gives way to it (src/styles/rail.css). The page is
										    1165px wide at most (`--page-max`) and rests in the
										    middle of a window wider than rail plus page. */}
										<div className="flex w-full flex-1 [--page-max:1165px] [--rail-pad:1rem] min-[1700px]:[--rail-pad:2.5rem]">
											<SiteRail
												communityOpen={communityOpen}
												leaderboardOpen={leaderboardOpen}
												signedInHint={signedInHint}
											/>
											{/* As wide as the rail while there is room for both. It stands
											    on the right, but comes before the page in the HTML: the page
											    arrives in parts, and a box after it would come last and push
											    the page to the left. */}
											<div
												aria-hidden="true"
												className="rail-balance order-last hidden group-data-[shell=site]/shell:lg:block"
											/>
											<div
												className="flex min-w-0 flex-1 flex-col group-data-[shell=site]/shell:mx-auto group-data-[shell=site]/shell:lg:max-w-(--page-max)"
												data-page-column=""
											>
												{children}
												<FooterGate>
													<Footer communityOpen={communityOpen} />
												</FooterGate>
											</div>
										</div>
									</main>
								</div>
							</div>
							<BottomNav
								communityOpen={communityOpen}
								leaderboardOpen={leaderboardOpen}
								signedInHint={signedInHint}
							/>
							<AgentLauncher signedInHint={signedInHint} />
						</ShellFrame>
					</div>
					{modal}
					{/* Notes the page under a sign in dialog (it reads the query). */}
					<Suspense fallback={null}>
						<PageUnderDialogTracker />
					</Suspense>
					{/* The edit history of a post, opened by the address. */}
					<Suspense fallback={null}>
						<PostHistoryHost signedInHint={signedInHint} />
					</Suspense>
					<FreshBuild />
					<SignUpEvents />
					<ScrollFades />
					<TouchGestures />
				</Providers>
			</body>
		</html>
	);
}
