"use client";

import type {
	AlertType,
	MyAlerts,
	MyPushAlerts,
} from "@updatenight/types/alerts";
import { Button } from "@updatenight/ui/components/button";
import { useEffect, useState } from "react";
import {
	currentPushSubscription,
	pushSupported,
	saveAlertTypes,
	serverKnowsBrowser,
	shownPushStatus,
	thisBrowserNeedsHomeScreen,
	turnOffPush,
	turnOnPush,
} from "@/src/lib/alerts";
import { AlertTypeSwitches } from "./alert-type-switches";

type Status =
	| "loading"
	| "unsupported"
	| "home-screen"
	| "blocked"
	| "off"
	| "on";

function devicesLine(devices: number): string {
	if (devices === 0) {
		return "No browser gets your alerts yet.";
	}
	return devices === 1
		? "1 browser gets your alerts."
		: `${devices} browsers get your alerts.`;
}

/**
 * Browser alerts through Web Push. The browser asks for permission only
 * after "Turn on in this browser" is pressed. Turning it off unsubscribes
 * this browser and removes it on the server.
 */
export function BrowserAlerts({
	data,
	onSaved,
	types,
}: {
	data: MyPushAlerts;
	onSaved: (next: MyAlerts) => void;
	types: AlertType[];
}) {
	const [found, setStatus] = useState<Status>("loading");
	const status = shownPushStatus(found, data.devices);
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState(false);

	// Read after the first render: the server can not know the browser.
	useEffect(() => {
		if (thisBrowserNeedsHomeScreen()) {
			setStatus("home-screen");
			return;
		}
		if (!pushSupported()) {
			setStatus("unsupported");
			return;
		}
		currentPushSubscription().then(async (subscription) => {
			if (subscription && (await serverKnowsBrowser(subscription.endpoint))) {
				setStatus("on");
				return;
			}
			setStatus(Notification.permission === "denied" ? "blocked" : "off");
		});
	}, []);

	async function turnOn() {
		setBusy(true);
		const result = await turnOnPush(data.publicKey);
		setBusy(false);
		if (result.ok) {
			setFailed(false);
			setStatus("on");
			onSaved(result.alerts);
			return;
		}
		if (result.reason === "denied") {
			setStatus(Notification.permission === "denied" ? "blocked" : "off");
			return;
		}
		setFailed(true);
	}

	async function turnOff() {
		setBusy(true);
		const { alerts, off } = await turnOffPush();
		setBusy(false);
		setFailed(!off);
		if (off) {
			setStatus("off");
		}
		if (alerts) {
			onSaved(alerts);
		}
	}

	async function saveType(type: AlertType, on: boolean) {
		setBusy(true);
		const next = await saveAlertTypes("push", { [type]: on });
		setBusy(false);
		setFailed(next === null);
		if (next) {
			onSaved(next);
		}
	}

	const notes: Record<Exclude<Status, "on" | "off">, string> = {
		blocked:
			"Notifications are blocked for this site. Allow them in your browser settings, then reload this page.",
		"home-screen":
			"On iPhone and iPad, add this site to your home screen first: tap Share, then Add to Home Screen. Open Update Night from there and turn on alerts here.",
		loading: "Checking this browser.",
		unsupported: "This browser can not show alerts.",
	};

	return (
		<div className="py-5 first:pt-0 last:pb-0">
			<div className="flex flex-wrap items-start justify-between gap-3">
				<div className="min-w-0">
					<h3 className="font-medium text-[14.5px] text-foreground">
						This browser
					</h3>
					<p className="mt-0.5 text-[13.5px] text-foreground/60 leading-relaxed">
						{status === "on" || status === "off"
							? devicesLine(data.devices)
							: notes[status]}
					</p>
				</div>
				{status === "off" && (
					<Button disabled={busy} onClick={turnOn} size="sm" type="button">
						{busy ? "Turning on" : "Turn on in this browser"}
					</Button>
				)}
				{status === "on" && (
					<Button
						disabled={busy}
						onClick={turnOff}
						size="sm"
						type="button"
						variant="outline"
					>
						Turn off here
					</Button>
				)}
			</div>
			{data.devices > 0 && status !== "loading" && (
				<AlertTypeSwitches
					disabled={busy}
					onChange={saveType}
					types={types}
					value={data.types}
				/>
			)}
			{failed && (
				<p className="mt-2 text-destructive text-sm" role="alert">
					That did not work. Please try again.
				</p>
			)}
		</div>
	);
}
