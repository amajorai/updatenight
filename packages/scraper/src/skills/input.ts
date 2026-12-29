import { z } from "zod";

const MAX_LINK_CHARS = 2048;

/** The input of a skill is missing, too long or not the kind it reads. */
export class SkillInputError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "SkillInputError";
	}
}

/** The checked input of a skill; the first problem is thrown in plain words. */
export function parseSkillInput<T>(schema: z.ZodType<T>, input: unknown): T {
	const result = schema.safeParse(input);
	if (!result.success) {
		throw new SkillInputError(
			result.error.issues[0]?.message ?? "The input is not valid."
		);
	}
	return result.data;
}

/** The `url` field of a skill; `what` names the link it needs. */
export function linkField(what: string) {
	return z
		.string({ error: `url must be ${what}.` })
		.trim()
		.min(1, `url must be ${what}.`)
		.max(MAX_LINK_CHARS, "The url is too long.");
}
