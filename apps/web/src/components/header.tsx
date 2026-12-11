"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { CartNavLink } from "@/src/components/cart-action-button";
import { HOME_HREF } from "@/src/lib/nav";
import { OPEN_SEARCH_EVENT } from "@/src/lib/search-events";
import { AgentOnboardingDialog } from "./agent-onboarding/agent-onboarding-dialog";
import { OfflineIndicator } from "./offline/offline-indicator";
import { SearchDialog } from "./search-dialog";
import { SeasonalHeaderEffects } from "./seasonal-header-effects";
import UserMenu from "./user-menu";

/**
 * The top of the frame. The search dialog and its shortcut live here for
 * every page, and so does the "Onboard your agent" dialog, which the account
 * menu opens. Only the admin gets a header bar: the site has its rail on the
 * left and the tab bar on small screens, so there the top holds nothing but
 * the seasonal particles and the offline notice, which take no room.
 */
export default function Header() {
	const pathname = usePathname() ?? "/";
	const isAdmin = pathname.startsWith("/admin");
	const [searchOpen, setSearchOpen] = useState(false);

	useEffect(() => {
		function onKeyDown(e: KeyboardEvent) {
			if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
				e.preventDefault();
				setSearchOpen((prev) => !prev);
			}
		}
		function onOpenSearch() {
			setSearchOpen(true);
		}
		document.addEventListener("keydown", onKeyDown);
		window.addEventListener(OPEN_SEARCH_EVENT, onOpenSearch);
		return () => {
			document.removeEventListener("keydown", onKeyDown);
			window.removeEventListener(OPEN_SEARCH_EVENT, onOpenSearch);
		};
	}, []);

	if (!isAdmin) {
		return (
			<>
				<SearchDialog onOpenChange={setSearchOpen} open={searchOpen} />
				<AgentOnboardingDialog />
				<div
					className="pointer-events-none absolute inset-x-0 top-0 z-30 h-16"
					data-site-top=""
				>
					<SeasonalHeaderEffects />
					<div className="relative z-[1] flex justify-center px-4 pt-2">
						{/* A solid pill under the tinted notice, so it reads over the page. */}
						<div className="pointer-events-auto rounded-full bg-background">
							<OfflineIndicator />
						</div>
					</div>
				</div>
			</>
		);
	}

	return (
		<>
			<SearchDialog onOpenChange={setSearchOpen} open={searchOpen} />
			<AgentOnboardingDialog />
			<header className="absolute inset-x-0 top-0 z-30">
				<div aria-hidden="true" className="un-header-blur" />
				<SeasonalHeaderEffects />
				<div className="relative z-[1] flex h-16 w-full items-center gap-2 px-4 sm:px-6">
					<Link
						aria-label="Update Night home"
						className="flex shrink-0 items-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
						href={HOME_HREF}
					>
						{/* biome-ignore lint/performance/noImgElement: SVG logo, no Next/Image needed */}
						{/* biome-ignore lint/correctness/useImageSize: SVG logo scales via CSS */}
						<img
							alt="Update Night"
							className="h-4 w-auto invert dark:invert-0"
							src="/logo.svg"
						/>
					</Link>
					<span className="ml-2 rounded-full bg-foreground/[0.06] px-2.5 py-0.5 text-[13px] text-foreground/60">
						Admin
					</span>
					<OfflineIndicator className="ml-2" />
					<div className="ml-auto flex shrink-0 items-center gap-1">
						<CartNavLink />
						<UserMenu />
					</div>
				</div>
			</header>
		</>
	);
}
