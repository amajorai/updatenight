"use client";

import {
	type CreatedEventWebhook,
	EVENT_WEBHOOK_EVENTS,
	EVENT_WEBHOOK_LABELS,
	type EventWebhookEvent,
	MAX_EVENT_WEBHOOK_URL_LENGTH,
} from "@updatenight/types/event-webhooks";
import { Button } from "@updatenight/ui/components/button";
import { Checkbox } from "@updatenight/ui/components/checkbox";
import {
	Credenza,
	CredenzaContent,
	CredenzaDescription,
	CredenzaFooter,
	CredenzaHeader,
	CredenzaTitle,
} from "@updatenight/ui/components/credenza";
import { Input } from "@updatenight/ui/components/input";
import { Label } from "@updatenight/ui/components/label";
import { type FormEvent, useId, useState } from "react";
import { createEventWebhook } from "@/src/lib/event-webhooks";

/**
 * Asks for the address and the events of a new webhook. Mount it with a new
 * `key` each time it opens, so it starts empty again.
 */
export function AddWebhookDialog({
	onCreated,
	onOpenChange,
	open,
}: {
	onCreated: (created: CreatedEventWebhook) => void;
	onOpenChange: (open: boolean) => void;
	open: boolean;
}) {
	const id = useId();
	const [url, setUrl] = useState("");
	const [events, setEvents] = useState<readonly EventWebhookEvent[]>([
		...EVENT_WEBHOOK_EVENTS,
	]);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState("");
	const ready = url.trim() !== "" && events.length > 0;

	function pick(event: EventWebhookEvent, on: boolean) {
		// Kept in the order of the list, whichever was ticked last.
		setEvents((picked) =>
			EVENT_WEBHOOK_EVENTS.filter((known) =>
				known === event ? on : picked.includes(known)
			)
		);
	}

	async function create(submit: FormEvent<HTMLFormElement>) {
		submit.preventDefault();
		if (saving || !ready) {
			return;
		}
		setSaving(true);
		setError("");
		const answer = await createEventWebhook({
			events: [...events],
			url: url.trim(),
		});
		setSaving(false);
		if ("error" in answer) {
			setError(answer.error);
			return;
		}
		onCreated(answer);
	}

	return (
		<Credenza onOpenChange={onOpenChange} open={open}>
			<CredenzaContent>
				<form className="grid gap-5" onSubmit={create}>
					<CredenzaHeader>
						<CredenzaTitle>Add a webhook</CredenzaTitle>
						<CredenzaDescription>
							We send a signed request to your address when something is
							published.
						</CredenzaDescription>
					</CredenzaHeader>
					<div className="grid gap-2">
						<Label htmlFor={`${id}-url`}>Address</Label>
						<Input
							aria-describedby={error ? `${id}-error` : undefined}
							aria-invalid={error ? true : undefined}
							autoComplete="off"
							id={`${id}-url`}
							inputMode="url"
							maxLength={MAX_EVENT_WEBHOOK_URL_LENGTH}
							onChange={(event) => setUrl(event.target.value)}
							placeholder="https://"
							required
							type="url"
							value={url}
						/>
					</div>
					<fieldset className="grid gap-3">
						<legend className="mb-3 font-medium text-sm">Send me</legend>
						{EVENT_WEBHOOK_EVENTS.map((event) => (
							<div className="flex items-center gap-2.5" key={event}>
								<Checkbox
									checked={events.includes(event)}
									id={`${id}-${event}`}
									onCheckedChange={(checked) => pick(event, checked === true)}
								/>
								<Label
									className="font-normal text-[13.5px]"
									htmlFor={`${id}-${event}`}
								>
									{EVENT_WEBHOOK_LABELS[event]}
								</Label>
							</div>
						))}
					</fieldset>
					{error && (
						<p
							className="text-[13px] text-destructive"
							id={`${id}-error`}
							role="alert"
						>
							{error}
						</p>
					)}
					<CredenzaFooter>
						<Button disabled={saving || !ready} type="submit">
							{saving ? "Adding" : "Add webhook"}
						</Button>
					</CredenzaFooter>
				</form>
			</CredenzaContent>
		</Credenza>
	);
}
