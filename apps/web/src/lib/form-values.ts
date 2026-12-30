import { COMMUNITY_TAG_LENGTH } from "@updatenight/types/community-limits";

/** The trimmed text of a form field, or an empty string when it is missing. */
export function formText(formData: FormData, name: string): string {
	return String(formData.get(name) ?? "").trim();
}

/** The non empty, trimmed items of a comma separated list such as tags. */
export function commaList(text: string): string[] {
	return text
		.split(",")
		.map((item) => item.trim())
		.filter(Boolean);
}

/** What a comma separated list holds: the word for one item, and the most. */
export interface ListRule {
	max: number;
	noun: string;
}

/** The line under a field with a list, before anything is typed. */
export function listHint({ max, noun }: ListRule): string {
	return `Up to ${max} ${noun}s, with commas between them. Each can have up to ${COMMUNITY_TAG_LENGTH} characters.`;
}

/** Why the API would refuse a list, in plain words, or null when it is fine. */
export function listProblem(
	items: readonly string[],
	{ max, noun }: ListRule
): string | null {
	if (items.length > max) {
		return `You can add up to ${max} ${noun}s. You have ${items.length}.`;
	}
	const long = items.find((item) => item.length > COMMUNITY_TAG_LENGTH);
	return long
		? `A ${noun} can have up to ${COMMUNITY_TAG_LENGTH} characters. "${long.slice(0, COMMUNITY_TAG_LENGTH)}..." is too long.`
		: null;
}
