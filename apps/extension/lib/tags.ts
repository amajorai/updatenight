// Tags of a save: how typed and pasted words become tags.

export const MAX_TAGS = 12;
export const TAG_LENGTH = 32;
const SEPARATORS = /[,\n]/;
const HASHES = /^#+/;

/** One tag as it is saved: no #, small letters, not too long. */
export function cleanTag(raw: string): string {
	return raw.trim().replace(HASHES, "").trim().toLowerCase().slice(0, TAG_LENGTH).trim();
}

/** `tags` with the words of `raw` added: "ai, agents" is two tags. No doubles, at most 12. */
export function addTags(tags: string[], raw: string): string[] {
	const next = [...tags];
	for (const part of raw.split(SEPARATORS)) {
		const tag = cleanTag(part);
		if (tag && next.length < MAX_TAGS && !next.includes(tag)) next.push(tag);
	}
	return next;
}

/** Does this pasted text hold more than one tag? */
export function hasSeveralTags(raw: string): boolean {
	return SEPARATORS.test(raw.trim());
}
