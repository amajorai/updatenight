import type { EntryDraft } from "@updatenight/types";
import { z } from "zod";
import { canonicalizeUrl, skipReasonForUrl } from "../bulk/canonical-url.ts";
import {
	type EntryExtractor,
	extractPublicEntry,
	githubRepoLink,
	loadEntryExtractor,
} from "./entry.ts";
import { linkField, parseSkillInput, SkillInputError } from "./input.ts";

const NEEDED_LINK = "the https link to one page";

const singleUrlInput = z.object({ url: linkField(NEEDED_LINK) });

export type SingleUrlInput = z.infer<typeof singleUrlInput>;

/** The single-url skill: one link in, one entry draft out. */
export async function runSingleUrlSkill(
	input: SingleUrlInput,
	extractor?: EntryExtractor
): Promise<EntryDraft> {
	const { url } = parseSkillInput(singleUrlInput, input);
	const canonical = canonicalizeUrl(url);
	if (!canonical) {
		throw new SkillInputError(`url must be ${NEEDED_LINK}.`);
	}
	const skipReason = skipReasonForUrl(canonical);
	if (skipReason) {
		throw new SkillInputError(
			`No entry can be made from ${url}: ${skipReason}.`
		);
	}
	// A repository is read through the GitHub API, by its canonical link.
	// Any other page keeps its own link: some only answer with www.
	return extractPublicEntry(
		githubRepoLink(url) ?? url,
		extractor ?? (await loadEntryExtractor())
	);
}
