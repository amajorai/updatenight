"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { useEffect, useLayoutEffect, useState } from "react";
import { AgentOnboardingButton } from "@/src/components/agent-onboarding/agent-onboarding-button";
import { PRIMARY_ACTION } from "@/src/components/gallery/gallery-classes";
import {
	ColumnEntrySlide,
	entryPace,
	SpotlightCarousel,
} from "@/src/components/home/home-spotlight";
import type { DiscoveryEntry } from "@/src/lib/catalog-entry";
import { requestCompose } from "@/src/lib/compose-events";
import {
	WELCOME_CLOSE_PATH,
	WELCOME_COOKIE,
	welcomeClosedCookie,
} from "@/src/lib/welcome";
import { setWelcomeVisible } from "@/src/lib/welcome-visible";

/** The second action on the welcome: a quiet pill that reads on the frame. */
const ONBOARD_ACTION =
	"inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full bg-background pr-4 pl-2.5 font-medium text-[14px] text-foreground outline-none transition-colors hover:bg-background/70 focus-visible:ring-2 focus-visible:ring-ring";

function closedInThisBrowser(): boolean {
	return document.cookie
		.split("; ")
		.some((part) => part.startsWith(`${WELCOME_COOKIE}=`));
}

/**
 * What Update Night is, for someone who lands on the feed. The explainer (a
 * short headline, one line and the actions) stays fixed at the top of the
 * frame; under it the carousel of the Directory turns through real tools, one
 * slide each, with the step player under the frame. The cross closes it for
 * good in this browser. The server leaves it out once the cookie is set, so
 * it does not flash on the next visit.
 */
export function WelcomeBanner({
	picks,
	signedIn,
}: {
	/** Real tools with a real picture. */
	picks: DiscoveryEntry[];
	signedIn: boolean;
}) {
	const [open, setOpen] = useState(true);
	const [index, setIndex] = useState(0);

	// A copy of the page kept for offline use may still carry the banner.
	useEffect(() => {
		if (closedInThisBrowser()) {
			setOpen(false);
		}
	}, []);

	// The card for the MCP server, skill and CLI has the same "Onboard your
	// agent" button and shows it only while the banner is gone. Told before the
	// first paint, so that button does not flash on a return to the page.
	useLayoutEffect(() => {
		if (!open) {
			return;
		}
		setWelcomeVisible(true);
		return () => setWelcomeVisible(false);
	}, [open]);

	function close() {
		setOpen(false);
		// Written here first, so a reload right after the click finds it.
		// biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store API is not in every browser yet
		document.cookie = welcomeClosedCookie(window.location.protocol);
		// The server sets it again (Safari keeps a cookie written by a page for a
		// week only) and marks the account of a signed-in visitor.
		fetch(WELCOME_CLOSE_PATH, { keepalive: true, method: "POST" }).catch(() => {
			// Without a connection the cookie above is enough for this browser.
		});
	}

	if (!open) {
		return null;
	}

	return (
		<div className="-mx-2 mb-5 sm:mx-0" data-welcome-banner="">
			<SpotlightCarousel
				frameClassName="@container"
				header={<WelcomeHeader signedIn={signedIn} />}
				index={index}
				label="About Update Night"
				labelFor={(i) => `Show ${picks[i]?.name}`}
				onIndexChange={setIndex}
				pace={entryPace}
				slides={picks.map((entry, i) => ({
					id: entry._id,
					node: <ColumnEntrySlide entry={entry} priority={i === 0} />,
				}))}
				slidesClassName={
					picks.length > 0 ? "mx-2 mb-2 rounded-[20px] bg-background/55" : ""
				}
			>
				<button
					aria-label="Close and do not show again"
					className="absolute top-3.5 right-3.5 z-10 flex size-9 cursor-pointer items-center justify-center rounded-full bg-background/70 text-foreground/60 outline-none backdrop-blur-sm transition-colors hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
					onClick={close}
					title="Close"
					type="button"
				>
					<X aria-hidden="true" className="size-4" />
				</button>
			</SpotlightCarousel>
		</div>
	);
}

/**
 * The explainer at the top of the banner: what Update Night is and the two
 * ways in. It stays put while the spotlights under it turn.
 */
function WelcomeHeader({ signedIn }: { signedIn: boolean }) {
	return (
		<div className="px-5 pt-5 pr-14 pb-5 sm:px-7 sm:pt-7 sm:pr-16 sm:pb-6">
			<h2 className="font-display font-normal text-[36px] text-foreground leading-none tracking-[-0.01em] sm:text-[42px]">
				The social network{" "}
				<span className="whitespace-nowrap text-foreground/55">
					for builders.
				</span>
			</h2>
			<p className="mt-2.5 max-w-[26rem] text-balance text-[15px] text-foreground/60 leading-relaxed">
				Show what you're building. See what others ship.
			</p>
			<div className="mt-4 flex flex-wrap items-center gap-2">
				{signedIn ? (
					<button
						className={`${PRIMARY_ACTION} cursor-pointer`}
						onClick={requestCompose}
						type="button"
					>
						Post an update
					</button>
				) : (
					<Link className={PRIMARY_ACTION} href="/signup">
						Join Update Night
					</Link>
				)}
				<AgentOnboardingButton
					className={ONBOARD_ACTION}
					logoChip="bg-frame"
					logos="ring-background group-hover/onboard:ring-background/70"
				/>
			</div>
		</div>
	);
}
