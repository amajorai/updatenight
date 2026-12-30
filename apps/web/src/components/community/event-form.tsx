"use client";

import type { BuildEventType } from "@updatenight/types";
import { COMMUNITY_MAX_TAGS } from "@updatenight/types/community-limits";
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
import { zonedInputToIso } from "@updatenight/ui/lib/time-zone";
import { CalendarPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import type { FormEvent } from "react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { PRIMARY_ACTION } from "@/src/components/gallery/gallery-classes";
import { apiPost } from "@/src/lib/api";
import { ApiError, problemText } from "@/src/lib/api-error";
import {
	dropEventDraft,
	eventDraftOf,
	keepEventAttempt,
	keepEventDraft,
	readEventAttempt,
	readEventDraft,
} from "@/src/lib/event-draft";
import {
	commaList,
	formText,
	linkProblem,
	listHint,
	listProblem,
} from "@/src/lib/form-values";
import { attemptFor, type SendAttempt } from "../composer/drafts";
import { FieldLabel } from "./portfolio-project-fields";

type EventMode = "online" | "in-person";

interface EventPayload {
	description: string;
	endsAt: string;
	location: string;
	mode: EventMode;
	prize: string;
	registrationUrl?: string;
	startsAt: string;
	tags: string[];
	title: string;
	type: BuildEventType;
}

function eventType(value: string): BuildEventType {
	if (value === "hackathon" || value === "meetup") {
		return value;
	}
	return "challenge";
}

function eventMode(value: string | undefined): EventMode {
	return value === "in-person" ? "in-person" : "online";
}

/** What the topics field of an event takes. */
const TOPICS = { max: COMMUNITY_MAX_TAGS, noun: "topic" } as const;

/** What is wrong with the times, in the words of the API. */
function timeProblem({ endsAt, startsAt }: EventPayload): string | null {
	if (new Date(startsAt) < new Date()) {
		return "Start time must be in the future.";
	}
	return new Date(endsAt) > new Date(startsAt)
		? null
		: "End time must be after start time.";
}

/** Why the API would refuse the event, or null when it is fine. */
function eventProblem(event: EventPayload): string | null {
	return (
		timeProblem(event) ??
		linkProblem(event.registrationUrl, "registration link") ??
		listProblem(event.tags, TOPICS)
	);
}

function readEventForm(formData: FormData, zone: string): EventPayload | null {
	const startsAt = zonedInputToIso(formText(formData, "startsAt"), zone);
	const endsAt = zonedInputToIso(formText(formData, "endsAt"), zone);
	if (!(startsAt && endsAt)) {
		return null;
	}

	return {
		description: formText(formData, "description"),
		endsAt,
		location: formText(formData, "location"),
		mode: eventMode(formText(formData, "mode")),
		prize: formText(formData, "prize"),
		registrationUrl: formText(formData, "registrationUrl") || undefined,
		startsAt,
		tags: commaList(formText(formData, "tags")),
		title: formText(formData, "title"),
		type: eventType(formText(formData, "type")),
	};
}

/**
 * The fields of a new event. What `owner` filled in stays in this tab until
 * the event is listed, so it is there again when the form opens again.
 */
export function EventForm({
	onListed,
	owner,
}: {
	onListed: () => void;
	/** The id of the signed-in person. */
	owner: string;
}) {
	const router = useRouter();
	const { zone } = useTimeZone();
	const [kept] = useState(() => readEventDraft(owner));
	const [mode, setMode] = useState(() => eventMode(kept.mode));
	const [startsAt, setStartsAt] = useState(kept.startsAt ?? "");
	const [saving, setSaving] = useState(false);
	const attempt = useRef<SendAttempt | null>(null);

	/** The same key again for the same event, so it is never listed twice. */
	function keyFor(payload: EventPayload): string {
		const next = attemptFor(
			attempt.current ?? readEventAttempt(owner),
			JSON.stringify(payload),
			() => crypto.randomUUID()
		);
		attempt.current = next;
		keepEventAttempt(owner, next);
		return next.key;
	}

	function keep(form: HTMLFormElement): boolean {
		return keepEventDraft(owner, eventDraftOf(new FormData(form)));
	}

	async function submitEvent(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (saving) {
			return;
		}

		const form = event.currentTarget;
		const payload = readEventForm(new FormData(form), zone);
		if (!payload) {
			toast.error("Add a start and end time.");
			return;
		}
		const problem = eventProblem(payload);
		if (problem) {
			toast.error(problem);
			return;
		}

		setSaving(true);
		try {
			await apiPost("/api/community/events", {
				...payload,
				eventKey: keyFor(payload),
			});
			dropEventDraft();
			toast.success("Your event is listed");
			onListed();
		} catch (error) {
			if (error instanceof ApiError && error.status === 409) {
				toast.error("Create a public profile before hosting an event.", {
					description: keep(form)
						? "What you filled in stays in this tab. Open the form again after that."
						: undefined,
				});
				router.push("/portfolio");
				return;
			}
			toast.error(problemText(error, "Could not list your event. Try again."));
		} finally {
			setSaving(false);
		}
	}

	return (
		<form
			className="mt-5 space-y-4"
			onChange={(event) => keep(event.currentTarget)}
			onSubmit={submitEvent}
		>
			<div className="grid gap-3 sm:grid-cols-2">
				<div>
					<FieldLabel htmlFor="event-title">Event name</FieldLabel>
					<Input
						defaultValue={kept.title}
						id="event-title"
						maxLength={120}
						name="title"
						placeholder="Weekend app challenge"
						required
					/>
				</div>
				<div>
					<FieldLabel htmlFor="event-type">Format</FieldLabel>
					<NativeSelect
						className="w-full"
						defaultValue={eventType(kept.type ?? "")}
						id="event-type"
						name="type"
					>
						<NativeSelectOption value="challenge">
							Build challenge
						</NativeSelectOption>
						<NativeSelectOption value="hackathon">Hackathon</NativeSelectOption>
						<NativeSelectOption value="meetup">
							Meetup or event
						</NativeSelectOption>
					</NativeSelect>
				</div>
				<div>
					<FieldLabel htmlFor="event-starts-at">Starts</FieldLabel>
					<Input
						aria-describedby="event-zone"
						defaultValue={kept.startsAt}
						id="event-starts-at"
						name="startsAt"
						onChange={(event) => setStartsAt(event.target.value)}
						required
						type="datetime-local"
					/>
				</div>
				<div>
					<FieldLabel htmlFor="event-ends-at">Ends</FieldLabel>
					<Input
						aria-describedby="event-zone"
						defaultValue={kept.endsAt}
						id="event-ends-at"
						name="endsAt"
						required
						type="datetime-local"
					/>
				</div>
				<p
					className="text-[13px] text-foreground/60 sm:col-span-2"
					id="event-zone"
				>
					Times are in <ViewerZoneName at={zonedInputToIso(startsAt, zone)} />.
					Everyone else sees them in their own time zone.
				</p>
				<div>
					<FieldLabel htmlFor="event-mode">Where</FieldLabel>
					<NativeSelect
						className="w-full"
						id="event-mode"
						name="mode"
						onChange={(event) => setMode(eventMode(event.target.value))}
						value={mode}
					>
						<NativeSelectOption value="online">Online</NativeSelectOption>
						<NativeSelectOption value="in-person">In person</NativeSelectOption>
					</NativeSelect>
				</div>
				<div>
					<FieldLabel htmlFor="event-location">
						{mode === "online" ? "Location details (optional)" : "Location"}
					</FieldLabel>
					<Input
						defaultValue={kept.location}
						id="event-location"
						maxLength={120}
						name="location"
						placeholder={
							mode === "online" ? "Platform or room" : "City or venue"
						}
						required={mode === "in-person"}
					/>
				</div>
				<div>
					<FieldLabel htmlFor="event-prize">Prize (optional)</FieldLabel>
					<Input
						defaultValue={kept.prize}
						id="event-prize"
						maxLength={120}
						name="prize"
						placeholder="Swag, credits, or a cash prize"
					/>
				</div>
				<div>
					<FieldLabel htmlFor="event-link">
						Registration link (optional)
					</FieldLabel>
					<Input
						defaultValue={kept.registrationUrl}
						id="event-link"
						name="registrationUrl"
						placeholder="https://example.com"
						type="url"
					/>
				</div>
			</div>
			<div>
				<FieldLabel htmlFor="event-description">
					What will people do?
				</FieldLabel>
				<Textarea
					className="min-h-24"
					defaultValue={kept.description}
					id="event-description"
					maxLength={4000}
					name="description"
					placeholder="Explain the prompt, how to take part, and what participants should bring."
					required
				/>
			</div>
			<div>
				<FieldLabel htmlFor="event-tags">Topics</FieldLabel>
				<Input
					aria-describedby="event-tags-hint"
					defaultValue={kept.tags}
					id="event-tags"
					name="tags"
					placeholder="AI, mobile, open source"
				/>
				<p
					className="mt-1.5 text-[12px] text-foreground/60"
					id="event-tags-hint"
				>
					{listHint(TOPICS)}
				</p>
			</div>
			<div className="flex justify-end">
				<button className={PRIMARY_ACTION} disabled={saving} type="submit">
					<CalendarPlus aria-hidden="true" className="size-3.5" />
					{saving ? "Publishing..." : "Publish event"}
				</button>
			</div>
		</form>
	);
}
