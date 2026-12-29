"use client";

import type { MyProDiscord } from "@updatenight/types/pro-discord";
import { Button, buttonVariants } from "@updatenight/ui/components/button";
import { useEffect, useState } from "react";
import { PANEL, SECTION_TITLE } from "@/src/components/gallery/gallery-classes";
import {
	loadMyProDiscord,
	proDiscordText,
	showsProDiscord,
	startProDiscordJoin,
} from "@/src/lib/pro-discord";

/** How often, and how many times, the card asks while a join runs. */
const CHECK_MS = 3000;
const CHECKS = 20;

/**
 * The "Discord group" section of the account page: join the private Discord
 * group of Pro, see the joined account, or retry what went wrong. The page
 * leaves it out while the server has the group off. A null `initial` means
 * the server render could not read it, so this browser asks once more.
 */
export function ProDiscordCard({
	initial,
	paid,
}: {
	initial: MyProDiscord | null;
	/** Whether the account has a paid plan, for when nothing could be read. */
	paid: boolean;
}) {
	const [place, setPlace] = useState(initial);
	const [loading, setLoading] = useState(initial === null);
	const [off, setOff] = useState(false);
	const [joining, setJoining] = useState(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		if (!loading) {
			return;
		}
		let current = true;
		loadMyProDiscord().then((next) => {
			if (!current) {
				return;
			}
			setLoading(false);
			if (next === "off") {
				setOff(true);
			} else if (next) {
				setPlace(next);
			}
		});
		return () => {
			current = false;
		};
	}, [loading]);

	const waiting = place?.state === "joining";
	useEffect(() => {
		if (!waiting) {
			return;
		}
		let left = CHECKS;
		const timer = window.setInterval(async () => {
			left--;
			if (left <= 0) {
				window.clearInterval(timer);
			}
			const next = await loadMyProDiscord();
			if (next && next !== "off") {
				setPlace(next);
			}
		}, CHECK_MS);
		return () => window.clearInterval(timer);
	}, [waiting]);

	// Back from Discord can show this page as it was left: the button must
	// not stay on "Opening Discord".
	useEffect(() => {
		const onShow = () => setJoining(false);
		window.addEventListener("pageshow", onShow);
		return () => window.removeEventListener("pageshow", onShow);
	}, []);

	async function join() {
		setJoining(true);
		setError(null);
		const start = await startProDiscordJoin();
		if ("url" in start) {
			window.location.assign(start.url);
			return;
		}
		setJoining(false);
		setError(start.error);
	}

	if (off || (place ? !showsProDiscord(place) : !paid)) {
		return null;
	}

	const text = place && proDiscordText(place);

	return (
		<section
			aria-labelledby="account-discord"
			className={`${PANEL} scroll-mt-6`}
			id="pro-discord"
		>
			<h2 className={`${SECTION_TITLE} mb-1`} id="account-discord">
				Discord group
			</h2>
			<p className="mb-5 text-muted-foreground text-xs">
				A private Discord server for Pro members.
			</p>
			{place && text ? (
				<div className="flex flex-wrap items-center justify-between gap-3">
					<p
						aria-live="polite"
						className={`min-w-0 flex-1 basis-60 break-words text-sm ${text.failed ? "text-destructive" : "text-foreground/70"}`}
					>
						{text.message}
					</p>
					{place.url && (
						<a
							className={buttonVariants({ size: "sm" })}
							href={place.url}
							rel="noopener noreferrer"
							target="_blank"
						>
							Open Discord
						</a>
					)}
					{text.action && place.pro && (
						<Button disabled={joining} onClick={join} size="sm" type="button">
							{joining ? "Opening Discord" : text.action}
						</Button>
					)}
				</div>
			) : (
				<div className="space-y-3">
					<p className="text-foreground/70 text-sm">
						{loading
							? "Loading your place in the group."
							: "Your place in the group could not be loaded right now."}
					</p>
					<Button
						disabled={loading}
						onClick={() => setLoading(true)}
						size="sm"
						type="button"
						variant="outline"
					>
						{loading ? "Loading" : "Retry"}
					</Button>
				</div>
			)}
			{error && (
				<p className="mt-3 text-destructive text-sm" role="alert">
					{error}
				</p>
			)}
		</section>
	);
}
