"use client";

import { Button } from "@updatenight/ui/components/button";
import { CredenzaFooter } from "@updatenight/ui/components/credenza";
import { DateField } from "@updatenight/ui/components/date-field";
import { Input } from "@updatenight/ui/components/input";
import {
	SelectField,
	type SelectOption,
} from "@updatenight/ui/components/select-field";
import { Textarea } from "@updatenight/ui/components/textarea";
import {
	useTimeZone,
	ViewerZoneName,
} from "@updatenight/ui/components/time-zone";
import { moveZonedInput, zonedInputToIso } from "@updatenight/ui/lib/time-zone";
import { type FormEvent, useState } from "react";
import { listHint } from "@/src/lib/form-values";
import type { AdminEventType } from "./actions";
import { type EventFormValues, TOPICS } from "./events-helpers";

const TYPE_OPTIONS: readonly SelectOption<AdminEventType>[] = [
	{ label: "Build challenge", value: "challenge" },
	{ label: "Hackathon", value: "hackathon" },
	{ label: "Meetup", value: "meetup" },
];

const MODE_OPTIONS: readonly SelectOption<EventFormValues["mode"]>[] = [
	{ label: "Online", value: "online" },
	{ label: "In person", value: "in-person" },
];

export interface EventEditorProps {
	initial: EventFormValues;
	onCancel: () => void;
	/** The values, and the zone the date fields are in. */
	onSubmit: (values: EventFormValues, zone: string) => Promise<void>;
	saving: boolean;
	submitLabel: string;
}

export function EventEditor({
	initial,
	onCancel,
	onSubmit,
	saving,
	submitLabel,
}: EventEditorProps) {
	const [values, setValues] = useState(initial);
	const { zone } = useTimeZone();
	const [formZone, setFormZone] = useState(zone);
	if (zone !== formZone) {
		// The zone changed while the form was open: keep the same instants.
		setFormZone(zone);
		setValues({
			...values,
			endsAt: moveZonedInput(values.endsAt, formZone, zone),
			startsAt: moveZonedInput(values.startsAt, formZone, zone),
		});
	}

	function set<K extends keyof EventFormValues>(
		key: K,
		value: EventFormValues[K]
	) {
		setValues((current) => ({ ...current, [key]: value }));
	}

	async function handleSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		await onSubmit(values, zone);
	}

	return (
		<form className="space-y-4" onSubmit={handleSubmit}>
			<div className="grid gap-4 sm:grid-cols-2">
				<div className="flex flex-col gap-1">
					<label
						className="text-muted-foreground text-xs"
						htmlFor="event-title"
					>
						Title
					</label>
					<Input
						autoFocus
						id="event-title"
						maxLength={120}
						onChange={(event) => set("title", event.target.value)}
						required
						value={values.title}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<label className="text-muted-foreground text-xs" htmlFor="event-type">
						Type
					</label>
					<SelectField
						className="w-full"
						id="event-type"
						onValueChange={(type) => set("type", type)}
						options={TYPE_OPTIONS}
						value={values.type}
					/>
				</div>
			</div>
			<div className="flex flex-col gap-1">
				<label
					className="text-muted-foreground text-xs"
					htmlFor="event-description"
				>
					Description
				</label>
				<Textarea
					id="event-description"
					maxLength={4000}
					onChange={(event) => set("description", event.target.value)}
					required
					rows={4}
					value={values.description}
				/>
			</div>
			<div className="grid gap-4 sm:grid-cols-2">
				<div className="flex flex-col gap-1">
					<label
						className="text-muted-foreground text-xs"
						htmlFor="event-starts"
					>
						Starts
					</label>
					<DateField
						id="event-starts"
						onValueChange={(value) => set("startsAt", value)}
						required
						value={values.startsAt}
						withTime
					/>
				</div>
				<div className="flex flex-col gap-1">
					<label className="text-muted-foreground text-xs" htmlFor="event-ends">
						Ends
					</label>
					<DateField
						id="event-ends"
						onValueChange={(value) => set("endsAt", value)}
						required
						value={values.endsAt}
						withTime
					/>
				</div>
				<p className="text-muted-foreground text-xs sm:col-span-2">
					Times are in{" "}
					<ViewerZoneName at={zonedInputToIso(values.startsAt, zone)} />.
				</p>
			</div>
			<div className="grid gap-4 sm:grid-cols-2">
				<div className="flex flex-col gap-1">
					<label className="text-muted-foreground text-xs" htmlFor="event-mode">
						Format
					</label>
					<SelectField
						className="w-full"
						id="event-mode"
						onValueChange={(mode) => set("mode", mode)}
						options={MODE_OPTIONS}
						value={values.mode}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<label
						className="text-muted-foreground text-xs"
						htmlFor="event-location"
					>
						Location or platform
					</label>
					<Input
						id="event-location"
						maxLength={120}
						onChange={(event) => set("location", event.target.value)}
						required={values.mode === "in-person"}
						value={values.location}
					/>
				</div>
			</div>
			<div className="grid gap-4 sm:grid-cols-2">
				<div className="flex flex-col gap-1">
					<label
						className="text-muted-foreground text-xs"
						htmlFor="event-prize"
					>
						Prize (optional)
					</label>
					<Input
						id="event-prize"
						maxLength={120}
						onChange={(event) => set("prize", event.target.value)}
						value={values.prize}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<label
						className="text-muted-foreground text-xs"
						htmlFor="event-registration"
					>
						Registration URL (optional)
					</label>
					<Input
						id="event-registration"
						onChange={(event) => set("registrationUrl", event.target.value)}
						type="url"
						value={values.registrationUrl}
					/>
				</div>
			</div>
			<div className="flex flex-col gap-1">
				<label className="text-muted-foreground text-xs" htmlFor="event-tags">
					Topics <span className="text-foreground/60">(comma-separated)</span>
				</label>
				<Input
					aria-describedby="event-tags-hint"
					id="event-tags"
					onChange={(event) => set("tags", event.target.value)}
					placeholder="AI, mobile, open source"
					value={values.tags}
				/>
				<p className="text-foreground/60 text-xs" id="event-tags-hint">
					{listHint(TOPICS)}
				</p>
			</div>
			<CredenzaFooter className="flex-row justify-end pt-2">
				<Button onClick={onCancel} type="button" variant="secondary">
					Cancel
				</Button>
				<Button disabled={saving} type="submit">
					{saving ? "Saving…" : submitLabel}
				</Button>
			</CredenzaFooter>
		</form>
	);
}
