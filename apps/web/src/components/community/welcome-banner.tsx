"use client";

import { X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { PRIMARY_ACTION } from "@/src/components/gallery/gallery-classes";
import { requestCompose } from "@/src/lib/compose-events";
import {
	WELCOME_CLOSE_PATH,
	WELCOME_COOKIE,
	WELCOME_MAX_AGE,
} from "@/src/lib/welcome";

/** A real tool with a real picture, shown on the right of the banner. */
export interface WelcomePick {
	href: string;
	image: string;
	name: string;
}

function closedInThisBrowser(): boolean {
	return document.cookie
		.split("; ")
		.some((part) => part.startsWith(`${WELCOME_COOKIE}=`));
}

/**
 * What Update Night is, for someone who lands on the feed: one frame over
 * the tabs, in the look of the top of the Directory (the frame colour, the
 * small pill with the accent dot, a short headline, one action and, where
 * the column is wide enough, pictures of real tools from the Directory). The
 * cross closes it for good in this browser. The server leaves it out once
 * the cookie is set, so it does not flash on the next visit.
 */
export function WelcomeBanner({
	picks,
	signedIn,
}: {
	picks: WelcomePick[];
	signedIn: boolean;
}) {
	const [open, setOpen] = useState(true);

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

	// Two or four pictures fill the grid; one or three would leave a hole.
	const shown = picks.slice(0, picks.length >= 4 ? 4 : 2);

	return (
		<section
			aria-label="About Update Night"
			className="@container relative -mx-2 mb-5 rounded-3xl bg-frame p-5 sm:mx-0 sm:p-7"
			data-welcome-banner=""
		>
			<div className="flex items-center gap-6">
				<div className="min-w-0 flex-1 @[34rem]:pr-0 pr-10">
					<p className="inline-flex h-8 w-fit items-center gap-2 rounded-full bg-background/70 px-3.5 text-[13px] text-foreground/65">
						<span
							aria-hidden="true"
							className="size-2 rounded-full accent-drift"
						/>
						New here?
					</p>
					<h2 className="mt-4 font-medium text-[28px] text-foreground leading-[1.04] tracking-[-0.035em] sm:text-[32px]">
						The social network{" "}
						<span className="whitespace-nowrap text-foreground/55">
							for builders.
						</span>
					</h2>
					<p className="mt-3 max-w-[22rem] text-[15px] text-foreground/60 leading-relaxed">
						Show what you're building. See what others ship.
					</p>
					{signedIn ? (
						<button
							className={`${PRIMARY_ACTION} mt-5 cursor-pointer`}
							onClick={requestCompose}
							type="button"
						>
							Post an update
						</button>
					) : (
						<Link className={`${PRIMARY_ACTION} mt-5`} href="/signup">
							Join Update Night
						</Link>
					)}
				</div>
				{shown.length >= 2 && (
					<ul className="@[34rem]:grid hidden w-[46%] shrink-0 grid-cols-2 gap-2.5 self-end">
						{shown.map((pick) => (
							<li key={pick.href}>
								<Link
									className="group/pick relative block aspect-[40/21] w-full overflow-hidden rounded-xl bg-background outline-none focus-visible:ring-2 focus-visible:ring-ring"
									href={pick.href}
								>
									<Image
										alt=""
										className="object-cover object-top transition-transform duration-500 ease-out group-hover/pick:scale-[1.04]"
										fill
										sizes="160px"
										src={pick.image}
									/>
									<span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/85 via-black/40 to-transparent px-2.5 pt-4 pb-1.5 font-medium text-[12px] text-white">
										{pick.name}
									</span>
								</Link>
							</li>
						))}
					</ul>
				)}
			</div>
			<button
				aria-label="Close and do not show again"
				className="absolute top-3.5 right-3.5 flex size-9 cursor-pointer items-center justify-center rounded-full bg-background/70 text-foreground/60 outline-none transition-colors hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
				onClick={close}
				title="Close"
				type="button"
			>
				<X aria-hidden="true" className="size-4" />
			</button>
		</section>
	);
}
