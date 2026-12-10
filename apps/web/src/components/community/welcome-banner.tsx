"use client";

import { X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AgentOnboardingButton } from "@/src/components/agent-onboarding/agent-onboarding-button";
import { PRIMARY_ACTION } from "@/src/components/gallery/gallery-classes";
import {
	ColumnEntrySlide,
	SpotlightCarousel,
	spotlightPace,
	spotlightPicture,
} from "@/src/components/home/home-spotlight";
import type { DiscoveryEntry } from "@/src/lib/catalog-entry";
import { requestCompose } from "@/src/lib/compose-events";
import {
	WELCOME_CLOSE_PATH,
	WELCOME_COOKIE,
	WELCOME_MAX_AGE,
} from "@/src/lib/welcome";

/** The second action on the welcome: a quiet pill that reads on the frame. */
const ONBOARD_ACTION =
	"inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full bg-background pr-4 pl-2.5 font-medium text-[14px] text-foreground outline-none transition-colors hover:bg-background/70 focus-visible:ring-2 focus-visible:ring-ring";

function closedInThisBrowser(): boolean {
	return document.cookie
		.split("; ")
		.some((part) => part.startsWith(`${WELCOME_COOKIE}=`));
}

/**
 * What Update Night is, for someone who lands on the feed: the carousel of
 * the top of the Directory, in the feed's column. It opens on the welcome
 * (a short headline, one action and, where the column is wide enough,
 * pictures of real tools), then turns through those tools, one slide each,
 * with the step player under it. The cross closes it for good in this
 * browser. The server leaves it out once the cookie is set, so it does not
 * flash on the next visit.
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

	function close() {
		setOpen(false);
		fetch(WELCOME_CLOSE_PATH, { keepalive: true, method: "POST" }).catch(() => {
			// Without a connection the browser remembers it by itself.
			// biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store API is not in every browser yet
			document.cookie = `${WELCOME_COOKIE}=1; Max-Age=${WELCOME_MAX_AGE}; Path=/; SameSite=Lax`;
		});
	}

	if (!open) {
		return null;
	}

	return (
		<div className="-mx-2 mb-5 sm:mx-0" data-welcome-banner="">
			<SpotlightCarousel
				frameClassName="@container"
				index={index}
				label="About Update Night"
				labelFor={(i) =>
					i === 0 ? "Show the welcome" : `Show ${picks[i - 1]?.name}`
				}
				onIndexChange={setIndex}
				pace={spotlightPace}
				slides={[
					{
						id: "welcome",
						node: (
							<WelcomeSlide
								onPick={(i) => setIndex(i + 1)}
								picks={picks}
								signedIn={signedIn}
							/>
						),
					},
					...picks.map((entry) => ({
						id: entry._id,
						node: <ColumnEntrySlide entry={entry} />,
					})),
				]}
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
 * The first slide: what Update Night is and one action. Where the column is
 * wide enough, pictures of the tools that follow; a click on one turns to its
 * slide, as the Directory's intro does.
 */
function WelcomeSlide({
	onPick,
	picks,
	signedIn,
}: {
	onPick: (index: number) => void;
	picks: DiscoveryEntry[];
	signedIn: boolean;
}) {
	// Two or four pictures fill the grid; one or three would leave a hole.
	const shown = picks.slice(0, picks.length >= 4 ? 4 : 2);
	return (
		<div className="flex h-full items-center gap-6 p-5 sm:p-7">
			<div className="min-w-0 flex-1 @[34rem]:pr-0 pr-10">
				<h2 className="font-medium text-[28px] text-foreground leading-[1.04] tracking-[-0.035em] sm:text-[32px]">
					The social network{" "}
					<span className="whitespace-nowrap text-foreground/55">
						for builders.
					</span>
				</h2>
				<p className="mt-3 max-w-[22rem] text-[15px] text-foreground/60 leading-relaxed">
					Show what you're building. See what others ship.
				</p>
				<div className="mt-5 flex flex-wrap items-center gap-2">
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
			{shown.length >= 2 && (
				<ul className="@[34rem]:grid hidden w-[46%] shrink-0 grid-cols-2 gap-2.5">
					{shown.map((entry, i) => {
						const src = spotlightPicture(entry);
						return (
							<li key={entry._id}>
								<button
									className="group/pick relative block aspect-[40/21] w-full cursor-pointer overflow-hidden rounded-xl bg-background text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
									onClick={() => onPick(i)}
									type="button"
								>
									{src && (
										<Image
											alt=""
											className="object-cover object-top transition-transform duration-500 ease-out group-hover/pick:scale-[1.04]"
											fill
											sizes="160px"
											src={src}
										/>
									)}
									<span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/85 via-black/40 to-transparent px-2.5 pt-4 pb-1.5 font-medium text-[12px] text-white">
										{entry.name}
									</span>
								</button>
							</li>
						);
					})}
				</ul>
			)}
		</div>
	);
}
