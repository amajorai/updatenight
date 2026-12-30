"use client";

import { Button } from "@updatenight/ui/components/button";
import { CalendarPlus, X } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import {
	EYEBROW,
	PANEL,
	PRIMARY_ACTION,
} from "@/src/components/gallery/gallery-classes";
import { authClient } from "@/src/lib/auth-client";
import { EventForm } from "./event-form";

const HOST_PATH = "/events?host=true";
const SIGN_IN_TO_HOST = `/login?redirect=${encodeURIComponent(HOST_PATH)}`;

/** Takes `host` out of the address, so a link to it opens the form again. */
function leaveHosting() {
	const url = new URL(window.location.href);
	if (url.searchParams.has("host")) {
		url.searchParams.delete("host");
		window.history.replaceState(null, "", url);
	}
}

/** The button and the form to list an event; /events?host=true opens it. */
export function EventComposer() {
	const router = useRouter();
	const hosting = useSearchParams().get("host") === "true";
	const {
		data: session,
		error: unchecked,
		isPending,
	} = authClient.useSession();
	const signedOut = !(isPending || unchecked || session?.user);
	const [mounted, setMounted] = useState(false);
	const [open, setOpen] = useState(hosting);
	const viewer = mounted ? session?.user : undefined;

	useEffect(() => {
		setMounted(true);
	}, []);

	useEffect(() => {
		if (!hosting) {
			return;
		}
		if (signedOut) {
			router.replace(SIGN_IN_TO_HOST);
			return;
		}
		setOpen(true);
	}, [hosting, router, signedOut]);

	function close() {
		setOpen(false);
		leaveHosting();
	}

	function listed() {
		close();
		router.refresh();
	}

	return (
		<div>
			{viewer ? (
				<button
					className={PRIMARY_ACTION}
					onClick={open ? close : () => setOpen(true)}
					type="button"
				>
					<CalendarPlus aria-hidden="true" className="size-3.5" />
					{open ? "Close form" : "Host a challenge"}
				</button>
			) : (
				<Link className={PRIMARY_ACTION} href={SIGN_IN_TO_HOST}>
					<CalendarPlus aria-hidden="true" className="size-3.5" />
					Sign in to host
				</Link>
			)}

			{open && viewer && (
				<section className={`${PANEL} mt-5`}>
					<div className="flex items-start justify-between gap-4">
						<div>
							<p className={EYEBROW}>Community calendar</p>
							<h2 className="mt-2 font-display text-[30px] leading-none sm:text-[36px]">
								Host something worth building for
							</h2>
							<p className="mt-2 text-[14px] text-foreground/60">
								Challenges, hackathons, and meetups are welcome.
							</p>
						</div>
						<Button
							aria-label="Close event form"
							className="-mt-1 -mr-1 rounded-full bg-background hover:bg-frame-hover"
							onClick={close}
							size="icon-sm"
							variant="ghost"
						>
							<X className="size-4" />
						</Button>
					</div>
					<EventForm key={viewer.id} onListed={listed} owner={viewer.id} />
				</section>
			)}
		</div>
	);
}
