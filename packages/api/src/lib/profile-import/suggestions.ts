import {
	COMMUNITY_MAX_SKILLS,
	COMMUNITY_MAX_TAGS,
	COMMUNITY_TAG_LENGTH,
} from "@updatenight/types/community-limits";
import type {
	ImportedField,
	ProfileImportField,
} from "@updatenight/types/profile-import";

/**
 * The longest value of each field, the same as the profile and project
 * routes accept (community-schemas.ts), so a suggestion can be saved as it is.
 */
export const FIELD_LIMITS: Record<ProfileImportField, number> = {
	bio: 600,
	displayName: 80,
	headline: 120,
	location: 80,
	skills: 420,
	websiteUrl: 2048,
};
export const PROJECT_LIMITS = {
	description: 2400,
	tagline: 180,
	title: 100,
} as const;
const MAX_LIST = {
	skills: COMMUNITY_MAX_SKILLS,
	tags: COMMUNITY_MAX_TAGS,
} as const;
const MAX_LIST_ITEM = COMMUNITY_TAG_LENGTH;

const SPACES = /\s+/g;
/** Control and direction marks, which could hide or reorder text. */
const HIDDEN_CHARACTERS =
	/[\p{Cc}\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]+/gu;

/** One line of plain text, cut at a word where that is possible. */
export function plainText(
	value: string | null | undefined,
	max: number
): string {
	const text = (value ?? "")
		.replace(HIDDEN_CHARACTERS, " ")
		.replace(SPACES, " ")
		.trim();
	if (text.length <= max) {
		return text;
	}
	const cut = text.slice(0, max);
	const space = cut.lastIndexOf(" ");
	return (space > max * 0.6 ? cut.slice(0, space) : cut).trim();
}

/** The different short items of a list, each once, whatever its case. */
export function shortList(
	values: readonly string[],
	kind: keyof typeof MAX_LIST
): string[] {
	const seen = new Set<string>();
	const kept: string[] = [];
	for (const value of values) {
		const item = plainText(value, MAX_LIST_ITEM + 1);
		const key = item.toLowerCase();
		if (item && item.length <= MAX_LIST_ITEM && !seen.has(key)) {
			seen.add(key);
			kept.push(item);
		}
		if (kept.length === MAX_LIST[kind]) {
			break;
		}
	}
	return kept;
}

/** A public http(s) address, or null for anything the routes would refuse. */
export function webAddress(value: string | null | undefined): string | null {
	const text = value?.trim();
	if (!text) {
		return null;
	}
	const full = text.includes("://") ? text : `https://${text}`;
	if (!URL.canParse(full) || full.length > FIELD_LIMITS.websiteUrl) {
		return null;
	}
	const url = new URL(full);
	const isWeb = url.protocol === "https:" || url.protocol === "http:";
	return isWeb && !url.username && !url.password && url.hostname.includes(".")
		? url.href
		: null;
}

/** The suggestions for one source, without the fields it has no value for. */
export function fieldsFrom(
	source: string,
	values: Partial<Record<ProfileImportField, string | null>>
): ImportedField[] {
	const fields: ImportedField[] = [];
	for (const [name, value] of Object.entries(values)) {
		const field = name as ProfileImportField;
		const text = plainText(value, FIELD_LIMITS[field]);
		if (text) {
			fields.push({ field, source, value: text });
		}
	}
	return fields;
}
