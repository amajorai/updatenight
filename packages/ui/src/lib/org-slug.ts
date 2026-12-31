/** A prime below 2^31, so every step stays an exact whole number. */
const HASH_SIZE = 2_147_483_647;

/** The same short text for the same name, for a name the address cannot hold. */
function shortCode(name: string): string {
	let hash = 7;
	for (const character of name) {
		hash = (hash * 31 + (character.codePointAt(0) ?? 0)) % HASH_SIZE;
	}
	return hash.toString(36);
}

/** Letters that are not a plain letter with an accent, as they are written. */
const LATIN_LETTERS: Record<string, string> = {
	æ: "ae",
	đ: "d",
	ð: "d",
	ħ: "h",
	ı: "i",
	ł: "l",
	ø: "o",
	œ: "oe",
	ß: "ss",
	þ: "th",
	ŧ: "t",
};

/**
 * The address of a publisher, made from its name. Accents become the plain
 * letter, and letters such as ł and ß their usual spelling. A name with no letter or number the address can hold, such as one
 * in Japanese or Cyrillic, gets an address of its own.
 */
export function toOrgSlug(name: string): string {
	const text = name
		.normalize("NFKD")
		.replace(/\p{M}+/gu, "")
		.trim();
	if (!text) {
		return "";
	}
	const slug = text
		.toLowerCase()
		.replace(/[^a-z0-9]/g, (letter) => LATIN_LETTERS[letter] ?? letter)
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");
	return slug || `publisher-${shortCode(text)}`;
}
