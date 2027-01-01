"use client";

import type { MyAlerts } from "@updatenight/types/alerts";
import { Button } from "@updatenight/ui/components/button";
import { useCallback, useEffect, useState } from "react";
import { PANEL, SECTION_TITLE } from "@/src/components/gallery/gallery-classes";
import { loadMyAlerts } from "@/src/lib/alerts";
import { myAlerts, useLiveState } from "@/src/lib/live-state";
import { BrowserAlerts } from "./browser-alerts";
import { EmailAlerts } from "./email-alerts";
import { TelegramAlerts } from "./telegram-alerts";

/**
 * The "Alerts" section of the account page: replies, new followers, new
 * posts of people you follow, daily summaries of topics you follow and new
 * digests, sent to Telegram or shown by this browser, and mails about replies
 * and new followers. The page leaves it out while the server has every channel
 * off. The first answer comes from the server render; null means it could not
 * be read there, so this browser asks once more before it shows anything. A 404 (alerts off) keeps the section out; any other failure
 * offers a retry.
 */
export function AlertSettings({ initial }: { initial: MyAlerts | null }) {
	const [loaded, setLoaded] = useState(initial);
	// A change made in this tab wins over the page Back replays from before it.
	const data = useLiveState(myAlerts, "me") ?? loaded;
	const onSaved = useCallback((next: MyAlerts) => myAlerts.set("me", next), []);
	const [checking, setChecking] = useState(initial === null);
	const [off, setOff] = useState(false);
	const [retrying, setRetrying] = useState(false);
	const [retryFailed, setRetryFailed] = useState(false);

	useEffect(() => {
		if (initial) {
			return;
		}
		let current = true;
		loadMyAlerts().then((next) => {
			if (!current) {
				return;
			}
			setChecking(false);
			if (next === "off") {
				setOff(true);
			} else if (next) {
				setLoaded(next);
			}
		});
		return () => {
			current = false;
		};
	}, [initial]);

	async function retry() {
		setRetrying(true);
		const next = await loadMyAlerts();
		setRetrying(false);
		if (next === "off") {
			setOff(true);
			return;
		}
		setRetryFailed(next === null);
		if (next) {
			setLoaded(next);
		}
	}

	if (!data && (checking || off)) {
		return null;
	}

	return (
		<section aria-labelledby="account-alerts" className={PANEL}>
			<h2 className={`${SECTION_TITLE} mb-1`} id="account-alerts">
				Alerts
			</h2>
			<p className="mb-5 text-muted-foreground text-xs">
				Short alerts when something happens around you on Update Night.
			</p>
			{data ? (
				<div className="divide-y divide-border">
					{data.email && <EmailAlerts data={data.email} onSaved={onSaved} />}
					{data.telegram && (
						<TelegramAlerts
							data={data.telegram}
							onSaved={onSaved}
							types={data.types}
						/>
					)}
					{data.push && (
						<BrowserAlerts
							data={data.push}
							onSaved={onSaved}
							types={data.types}
						/>
					)}
				</div>
			) : (
				<div className="space-y-3">
					<p className="text-foreground/70 text-sm">
						Your alert settings could not be loaded right now.
					</p>
					<Button
						disabled={retrying}
						onClick={retry}
						size="sm"
						type="button"
						variant="outline"
					>
						{retrying ? "Loading" : "Try again"}
					</Button>
					{retryFailed && (
						<p className="text-destructive text-sm" role="alert">
							That did not work. Please try again in a few minutes.
						</p>
					)}
				</div>
			)}
		</section>
	);
}
