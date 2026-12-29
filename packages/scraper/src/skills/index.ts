/**
 * The extractors as five skills any client can call on its own. The
 * SKILL.md of each is in packages/scraper/skills/<name>.
 */
export {
	type BulkTextInput,
	type BulkTextResult,
	runBulkTextSkill,
} from "./bulk-text.ts";
export type { CandidateUrls, LinkProblem } from "./candidates.ts";
export { type DiscordLinkInput, runDiscordLinkSkill } from "./discord-link.ts";
export { type GithubStarsInput, runGithubStarsSkill } from "./github-stars.ts";
export { SkillInputError } from "./input.ts";
export { runSingleUrlSkill, type SingleUrlInput } from "./single-url.ts";
export {
	runTelegramLinkSkill,
	type TelegramLinkInput,
} from "./telegram-link.ts";
