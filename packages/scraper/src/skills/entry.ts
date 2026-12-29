/**
 * The one way the single-url, github-stars and bulk-text skills turn a link
 * into an entry draft: extractEntryFromUrl of @updatenight/ai, behind the
 * guarded read of the bulk pipeline. That read comes first because the
 * extractor would otherwise ask the model about a page nobody could open.
 */
import { EntryDraftSchema } from "@updatenight/ai/extract-schemas";
import type { EntryDraft } from "@updatenight/types";
import { canonicalizeUrl } from "../bulk/canonical-url.ts";
import { assertAiLogin } from "../bulk/claude-login.ts";
import {
	type ContentDeps,
	fetchSourceContent,
	githubRepoOf,
} from "../bulk/content.ts";

export interface EntryExtractor {
	/** Throws when the AI settings of this machine are missing or wrong. */
	assertReady: () => void;
	content: ContentDeps;
	extract: (url: string) => Promise<EntryDraft>;
	/** When an AI limit lifts, or null for any other error. */
	limitRetryAt: (error: unknown) => Date | null;
}

export async function loadEntryExtractor(): Promise<EntryExtractor> {
	const ai = await import("@updatenight/ai");
	const { env } = await import("@updatenight/env/server");
	return {
		assertReady: () => assertAiLogin(ai.resolveAiBackend().kind),
		content: { githubToken: env.GITHUB_PUBLIC_TOKEN },
		extract: async (url) => (await ai.extractEntryFromUrl(url)).data,
		limitRetryAt: ai.aiLimitRetryAt,
	};
}

/** The canonical link of the repository a link opens, or null for any other. */
export function githubRepoLink(url: string): string | null {
	// GitHub adds ?tab=readme-ov-file and the like to the same page.
	const link = canonicalizeUrl(url)?.split("?")[0];
	return link && githubRepoOf(link) ? link : null;
}

/** The draft checked against the real schema. */
function checkedDraft(data: EntryDraft, url: string): EntryDraft {
	// A draft from the extraction cache can hold null for a field left out.
	const draft = Object.fromEntries(
		Object.entries(data).filter(([, value]) => value !== null)
	);
	const result = EntryDraftSchema.safeParse(draft);
	if (!result.success) {
		const issue = result.error.issues[0];
		throw new Error(
			`The entry made from ${url} is not valid: ${issue?.path.join(".")}: ${issue?.message}`
		);
	}
	return draft as unknown as EntryDraft;
}

/**
 * One entry draft from one public link. Private addresses, private
 * repositories and pages that cannot be read are errors, never a draft.
 */
export async function extractPublicEntry(
	url: string,
	extractor: EntryExtractor
): Promise<EntryDraft> {
	extractor.assertReady();
	const page = await fetchSourceContent(url, extractor.content);
	if (page.state !== "ok") {
		throw new Error(`Could not read ${url}: ${page.error ?? page.state}`);
	}
	return checkedDraft(await extractor.extract(page.url), page.url);
}
