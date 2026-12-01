import type { AdminEventInput, AdminEventRow, AdminEventType } from "./actions";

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

export function localDateTime(value: string): string {
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) {
		return "";
	}
	const localDate = new Date(
		date.getTime() - date.getTimezoneOffset() * 60_000
	);
	return localDate.toISOString().slice(0, 16);
}

export function eventToForm(event: AdminEventRow): EventFormValues {
	return {
		description: event.description,
		endsAt: localDateTime(event.endsAt),
		location: event.location,
		mode: event.mode,
		prize: event.prize,
		registrationUrl: event.registrationUrl ?? "",
		startsAt: localDateTime(event.startsAt),
		tags: event.tags.join(", "),
		title: event.title,
		type: event.type,
	};
}

export function eventInput(values: EventFormValues): AdminEventInput {
	return {
		description: values.description,
		endsAt: new Date(values.endsAt).toISOString(),
		location: values.location,
		mode: values.mode,
		prize: values.prize,
		...(values.registrationUrl.trim()
			? { registrationUrl: values.registrationUrl.trim() }
			: {}),
		startsAt: new Date(values.startsAt).toISOString(),
		tags: values.tags
			.split(",")
			.map((tag) => tag.trim())
			.filter(Boolean),
		title: values.title,
		type: values.type,
	};
}

export function eventDateRange(event: AdminEventRow): string {
	const start = new Date(event.startsAt)
		.toISOString()
		.replace("T", " ")
		.slice(0, 16);
	const end = new Date(event.endsAt)
		.toISOString()
		.replace("T", " ")
		.slice(0, 16);
	return `${start} – ${end} UTC`;
}
