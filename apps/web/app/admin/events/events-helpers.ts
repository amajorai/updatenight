import { COMMUNITY_MAX_TAGS } from "@updatenight/types/community-limits";
import {
	changedKeys,
	pickFields,
} from "@updatenight/ui/lib/admin/changed-fields";
import {
	isoToZonedInput,
	zonedInputToIso,
} from "@updatenight/ui/lib/time-zone";
import type {
	AdminEventInput,
	AdminEventPatch,
	AdminEventRow,
	AdminEventType,
} from "./actions";

export interface EventFormValues {
	description: string;
	endsAt: string;
	location: string;
	mode: "online" | "in-person";
	prize: string;
	registrationUrl: string;
	startsAt: string;
	tags: string;
	title: string;
	type: AdminEventType;
}

/** What the topics field of an event takes. */
export const TOPICS = { max: COMMUNITY_MAX_TAGS, noun: "topic" } as const;

export const EMPTY_FORM: EventFormValues = {
	description: "",
	endsAt: "",
	location: "",
	mode: "online",
	prize: "",
	registrationUrl: "",
	startsAt: "",
	tags: "",
	title: "",
	type: "challenge",
};

/** The form of an event; its date inputs hold wall times of `zone`. */
export function eventToForm(
	event: AdminEventRow,
	zone: string
): EventFormValues {
	return {
		description: event.description,
		endsAt: isoToZonedInput(event.endsAt, zone),
		location: event.location,
		mode: event.mode,
		prize: event.prize,
		registrationUrl: event.registrationUrl ?? "",
		startsAt: isoToZonedInput(event.startsAt, zone),
		tags: event.tags.join(", "),
		title: event.title,
		type: event.type,
	};
}

/** What the form saves, or null when a date is missing or not a real one. */
export function eventInput(
	values: EventFormValues,
	zone: string
): AdminEventInput | null {
	const startsAt = zonedInputToIso(values.startsAt, zone);
	const endsAt = zonedInputToIso(values.endsAt, zone);
	if (!(startsAt && endsAt)) {
		return null;
	}
	return {
		description: values.description,
		endsAt,
		location: values.location,
		mode: values.mode,
		prize: values.prize,
		...(values.registrationUrl.trim()
			? { registrationUrl: values.registrationUrl.trim() }
			: {}),
		startsAt,
		tags: values.tags
			.split(",")
			.map((tag) => tag.trim())
			.filter(Boolean),
		title: values.title,
		type: values.type,
	};
}

/**
 * What an edit saves: only the fields the admin changed since the form was
 * opened, so it does not put back what somebody else saved in the meantime.
 * `input` is the form's own input; an emptied link is sent as "".
 */
export function eventChanges(
	event: AdminEventRow,
	values: EventFormValues,
	input: AdminEventInput,
	zone: string
): AdminEventPatch {
	return pickFields(
		{ ...input, registrationUrl: input.registrationUrl ?? "" },
		changedKeys(eventToForm(event, zone), values)
	);
}
