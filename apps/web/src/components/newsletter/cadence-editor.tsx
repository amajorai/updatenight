"use client";

import type { SubscriberPreferences } from "@updatenight/types/newsletter";
import { Button } from "@updatenight/ui/components/button";
import { cn } from "@updatenight/ui/lib/utils";
import { useState } from "react";
import type {
	CadenceChoice,
	MyNewsletterSaved,
	NewsletterFailure,
	NewsletterResult,
} from "@/src/lib/newsletter";
import { saveFailureText, saveNote } from "./cadence-messages";
import { CadenceSwitches } from "./cadence-switches";
import {
	effectiveCadences,
	sendingStopped,
	subscriptionNote,
} from "./subscription-status";

type SaveState =
	| { step: "idle" }
	| { step: "saving" }
	| { message: string; step: "saved" }
	| { message: string; step: "failed" };

/**
 * The cadence switches with their Save button and what the save did.
 * The email settings page and the account page both use it; each passes
 * how it saves (by the email link's token, or by the session).
 */
export function CadenceEditor({
	addressVerified = null,
	buttonClassName,
	dailyAvailable,
	onFailure,
	onSave,
	onSaved,
	preferences,
}: {
	/**
	 * Whether the address of the signed-in account is verified. Null on the
	 * page behind an email link, and while the session is not known.
	 */
	addressVerified?: boolean | null;
	buttonClassName?: string;
	dailyAvailable: boolean;
	/** A failure the page shows in its own way, such as a broken link; true when it did. */
	onFailure?: (reason: NewsletterFailure) => boolean;
	onSave: (
		choice: CadenceChoice
	) => Promise<NewsletterResult<MyNewsletterSaved>>;
	onSaved: (saved: MyNewsletterSaved) => void;
	/** Null when the address is not on the list yet. */
	preferences: SubscriberPreferences | null;
}) {
	const [choice, setChoice] = useState<CadenceChoice>(() =>
		effectiveCadences(preferences)
	);
	// The pick the owner of the address was asked about when the server had
	// no row to answer with, so Save does not offer to ask the same again.
	const [emailedFor, setEmailedFor] = useState<CadenceChoice | null>(null);
	const [save, setSave] = useState<SaveState>({ step: "idle" });
	const current = emailedFor ?? effectiveCadences(preferences);
	const stopped = preferences ? sendingStopped(preferences.status) : false;
	const changed =
		choice.weekly !== current.weekly ||
		choice.daily !== current.daily ||
		choice.forYou !== current.forYou;
	const note = preferences ? subscriptionNote(preferences) : null;

	async function onClick() {
		setSave({ step: "saving" });
		const result = await onSave(choice);
		if (result.ok) {
			onSaved(result.data);
			const note = saveNote(result.data, {
				addressVerified,
				before: preferences,
			});
			// The switches show what the server keeps. Without a row to show
			// they keep the reader's pick: as the saved state when the owner of
			// the address was asked, as an open change when nothing was changed.
			if (result.data.preferences) {
				setChoice(effectiveCadences(result.data.preferences));
				setEmailedFor(null);
			} else if (note.kept) {
				setEmailedFor(choice);
			}
			setSave({ step: note.kept ? "saved" : "failed", message: note.text });
			return;
		}
		if (onFailure?.(result.reason)) {
			setSave({ step: "idle" });
			return;
		}
		setSave({ step: "failed", message: saveFailureText(result.reason) });
	}

	return (
		<div className="space-y-5">
			{note && save.step !== "saved" && (
				<p className="rounded-lg bg-muted px-3 py-2.5 text-foreground/80 text-sm">
					{note}
				</p>
			)}
			<CadenceSwitches
				dailyAvailable={dailyAvailable}
				disabled={stopped || save.step === "saving"}
				onChange={(next) => {
					setChoice(next);
					setSave({ step: "idle" });
				}}
				value={choice}
			/>
			{!stopped && (
				<div className="space-y-3">
					<Button
						className={cn("w-full", buttonClassName)}
						disabled={!changed || save.step === "saving"}
						onClick={onClick}
						type="button"
					>
						{save.step === "saving" ? "Saving" : "Save"}
					</Button>
					{save.step === "saved" && (
						<p className="text-foreground/70 text-sm" role="status">
							{save.message}
						</p>
					)}
					{save.step === "failed" && (
						<p className="text-destructive text-sm" role="alert">
							{save.message}
						</p>
					)}
				</div>
			)}
		</div>
	);
}
