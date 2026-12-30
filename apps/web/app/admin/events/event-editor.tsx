"use client";

import { Button } from "@updatenight/ui/components/button";
import { CredenzaFooter } from "@updatenight/ui/components/credenza";
import { Input } from "@updatenight/ui/components/input";
import {
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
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

export interface EventEditorProps {
	initial: EventFormValues;
	onCancel: () => void;
	/** The values, and the zone the date inputs are in. */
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
					<NativeSelect
						className="w-full"
						id="event-type"
						onChange={(event) =>
							set("type", event.target.value as AdminEventType)
						}
						value={values.type}
					>
						<NativeSelectOption value="challenge">
							Build challenge
						</NativeSelectOption>
						<NativeSelectOption value="hackathon">Hackathon</NativeSelectOption>
						<NativeSelectOption value="meetup">Meetup</NativeSelectOption>
					</NativeSelect>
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
					<Input
						id="event-starts"
						onChange={(event) => set("startsAt", event.target.value)}
						required
						type="datetime-local"
						value={values.startsAt}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<label className="text-muted-foreground text-xs" htmlFor="event-ends">
						Ends
					</label>
					<Input
						id="event-ends"
						onChange={(event) => set("endsAt", event.target.value)}
						required
						type="datetime-local"
						value={values.endsAt}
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
					<NativeSelect
						className="w-full"
						id="event-mode"
						onChange={(event) =>
							set("mode", event.target.value as EventFormValues["mode"])
						}
						value={values.mode}
					>
						<NativeSelectOption value="online">Online</NativeSelectOption>
						<NativeSelectOption value="in-person">In person</NativeSelectOption>
					</NativeSelect>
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
