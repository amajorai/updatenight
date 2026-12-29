import type { EntryDraft } from "@updatenight/types";
import { z } from "zod";
import { extractUrlsFromText, keepableUrls } from "../bulk/canonical-url.ts";
import { runPool } from "../bulk/run-pool.ts";
import { errorMessage } from "../error-text.ts";
import {
	type CandidateUrls,
	type LinkProblem,
	publicCandidates,
	type UrlCheck,
} from "./candidates.ts";
import {
	type EntryExtractor,
	extractPublicEntry,
	loadEntryExtractor,
} from "./entry.ts";
import { parseSkillInput, SkillInputError } from "./input.ts";

const MAX_TEXT_CHARS = 100_000;
/** Every link costs one AI call, so one text cannot start hundreds. */
export const MAX_BULK_TEXT_LINKS = 20;
const CONCURRENCY = 3;
const NEEDED_TEXT = "text must be the text to read links from.";

const bulkTextInput = z.object({
	text: z
		.string({ error: NEEDED_TEXT })
		.trim()
		.min(1, NEEDED_TEXT)
		.max(MAX_TEXT_CHARS, `text can have at most ${MAX_TEXT_CHARS} characters.`),
});

export type BulkTextInput = z.infer<typeof bulkTextInput>;

export interface BulkTextResult extends CandidateUrls {
	/** One draft for each link that could be read, in the order of `urls`. */
	entries: EntryDraft[];
	/** Links of `urls` that gave no draft. */
	failed: LinkProblem[];
}

export interface BulkTextDeps {
	checkUrl?: UrlCheck;
	extractor?: EntryExtractor;
}

/**
 * The bulk-text skill: raw text in, its links and one entry draft for each
 * out. Only the links are used; the text itself never reaches the model.
 */
export async function runBulkTextSkill(
	input: BulkTextInput,
	deps: BulkTextDeps = {}
): Promise<BulkTextResult> {
	const { text } = parseSkillInput(bulkTextInput, input);
	const found = keepableUrls(extractUrlsFromText(text));
	if (found.length > MAX_BULK_TEXT_LINKS) {
		throw new SkillInputError(
			`The text has ${found.length} links; at most ${MAX_BULK_TEXT_LINKS} are read at once. Split it up.`
		);
	}
	const candidates = await publicCandidates(found, deps.checkUrl);
	const { urls } = candidates;
	if (urls.length === 0) {
		return { ...candidates, entries: [], failed: [] };
	}

	const extractor = deps.extractor ?? (await loadEntryExtractor());
	extractor.assertReady();
	const drafts = new Map<string, EntryDraft>();
	const reasons = new Map<string, string>();
	const isLimit = (error: unknown) => extractor.limitRetryAt(error) !== null;
	const readLink = async (url: string) => {
		try {
			drafts.set(url, await extractPublicEntry(url, extractor));
		} catch (error) {
			reasons.set(url, errorMessage(error));
			if (isLimit(error)) {
				throw error;
			}
		}
	};
	// An AI limit stops the rest; the drafts made before it are kept.
	const stopReason = await runPool(urls, CONCURRENCY, readLink, isLimit).then(
		() => "",
		errorMessage
	);
	return {
		...candidates,
		entries: urls.flatMap((url) => drafts.get(url) ?? []),
		failed: urls
			.filter((url) => !drafts.has(url))
			.map((url) => ({ reason: reasons.get(url) ?? stopReason, url })),
	};
}
