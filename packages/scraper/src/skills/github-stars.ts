import type { EntryDraft } from "@updatenight/types";
import { z } from "zod";
import {
	type EntryExtractor,
	extractPublicEntry,
	githubRepoLink,
	loadEntryExtractor,
} from "./entry.ts";
import { linkField, parseSkillInput, SkillInputError } from "./input.ts";

const NEEDED_LINK =
	"a link to a GitHub repository, such as https://github.com/owner/repo";

const githubStarsInput = z.object({ url: linkField(NEEDED_LINK) });

export type GithubStarsInput = z.infer<typeof githubStarsInput>;

/** The github-stars skill: one public repository in, one entry draft out. */
export async function runGithubStarsSkill(
	input: GithubStarsInput,
	extractor?: EntryExtractor
): Promise<EntryDraft> {
	const { url } = parseSkillInput(githubStarsInput, input);
	const repo = githubRepoLink(url);
	if (!repo) {
		throw new SkillInputError(`url must be ${NEEDED_LINK}.`);
	}
	const draft = await extractPublicEntry(
		repo,
		extractor ?? (await loadEntryExtractor())
	);
	return { ...draft, source: { kind: "github" } };
}
