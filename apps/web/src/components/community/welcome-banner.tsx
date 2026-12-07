"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { PRIMARY_ACTION } from "@/src/components/gallery/gallery-classes";
import { requestCompose } from "@/src/lib/compose-events";
import {
	WELCOME_CLOSE_PATH,
	WELCOME_COOKIE,
	WELCOME_MAX_AGE,
} from "@/src/lib/welcome";

function closedInThisBrowser(): boolean {
	return document.cookie
		.split("; ")
		.some((part) => part.startsWith(`${WELCOME_COOKIE}=`));
}

/**
 * What Update Night is, for someone who lands on the feed: one frame over
 * the tabs, in the look of the top of the Directory (the frame colour, the
 * small pill with the accent dot, a short headline and one action). The
 * cross closes it for good in this browser. The server leaves it out once
 * the cookie is set, so it does not flash on the next visit.
 */
export function WelcomeBanner({ signedIn }: { signedIn: boolean }) {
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

	return (
		<section
			aria-label="About Update Night"
			className="relative mb-5 overflow-hidden rounded-3xl bg-frame p-5 sm:p-7"
			data-welcome-banner=""
		>
			{/* The accent of the site as one crisp disc, cut by the corner. */}
			<span
				aria-hidden="true"
				className="pointer-events-none absolute -right-14 -bottom-24 size-56 rounded-full accent-drift sm:-right-10 sm:-bottom-28 sm:size-72"
			/>
			<div className="relative max-w-[26rem] pr-10">
				<p className="inline-flex h-8 w-fit items-center gap-2 rounded-full bg-background/70 px-3.5 text-[13px] text-foreground/65">
					<span
						aria-hidden="true"
						className="size-2 rounded-full accent-drift"
					/>
					New here?
				</p>
				<h2 className="mt-5 font-medium text-[28px] text-foreground leading-[1.04] tracking-[-0.035em] sm:text-[34px]">
					The social network{" "}
					<span className="text-foreground/55">for builders.</span>
				</h2>
				<p className="mt-3 text-[15px] text-foreground/60 leading-relaxed">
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
