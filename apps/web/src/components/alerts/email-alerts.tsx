"use client";

import {
	EMAIL_ALERT_TYPES,
	type EmailAlertType,
	type MyAlerts,
	type MyEmailAlerts,
} from "@updatenight/types/alerts";
import { useState } from "react";
import { saveAlertTypes } from "@/src/lib/alerts";
import { AlertTypeSwitches } from "./alert-type-switches";

/**
 * The mails about replies and new followers, and about jobs when the server
 * sends those, each with its own switch. The unsubscribe link in such a mail turns off the same switch.
 */
export function EmailAlerts({
	data,
	onSaved,
}: {
	data: MyEmailAlerts;
	onSaved: (next: MyAlerts) => void;
}) {
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState(false);
	const types = EMAIL_ALERT_TYPES.filter(
		(type) => data.types[type] !== undefined
	);

	async function saveType(type: EmailAlertType, on: boolean) {
		setBusy(true);
		const next = await saveAlertTypes("email", { [type]: on });
		setBusy(false);
		setFailed(next === null);
		if (next) {
			onSaved(next);
		}
	}

	return (
		<div className="py-5 first:pt-0 last:pb-0">
			<h3 className="font-medium text-[14.5px] text-foreground">Email</h3>
			<p className="mt-0.5 text-[13.5px] text-foreground/60 leading-relaxed">
				{data.verified
					? "Sent to the email address of your account."
					: "Confirm your email address first. Until then no alert emails are sent."}
			</p>
			<AlertTypeSwitches
				disabled={busy}
				onChange={saveType}
				types={types}
				value={{ job: false, ...data.types }}
			/>
			{failed && (
				<p className="mt-2 text-destructive text-sm" role="alert">
					That did not work. Please try again.
				</p>
			)}
		</div>
	);
}
