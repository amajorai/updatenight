import type { EntryDraft } from "@updatenight/types";

export interface SkillInput {
	kind?: "tool" | "skill" | "mcp";
	text?: string;
	url?: string;
}

export interface SkillOutput {
	entries: EntryDraft[];
	jobId?: string;
	urlCount?: number;
}

export async function runGithubStarsSkill(): Promise<SkillOutput> {
	const { discoverGitHubStars } = await import("../adapters/github.ts");
	const { enqueue } = await import("../runner.ts");
	const candidates = await discoverGitHubStars();
	const jobId = await enqueue("github", candidates);
	return { entries: [], jobId, urlCount: candidates.length };
}

export async function runSingleUrlSkill(input: {
	url: string;
	kind?: "tool" | "skill" | "mcp";
}): Promise<SkillOutput> {
	const { extractEntryFromUrl } = await import("@updatenight/ai");
	const entry = await extractEntryFromUrl(input.url);
	if (input.kind) {
		entry.kind = input.kind;
	}
	return { entries: [entry] };
}

export async function runBulkTextSkill(input: {
	text: string;
	kind?: "tool" | "skill" | "mcp";
}): Promise<SkillOutput> {
	const { extractEntriesFromText } = await import("@updatenight/ai");
	const urlRegex = /https?:\/\/[^\s<>"{}|\\^`[\]]+/g;
	const urls = [...new Set(input.text.match(urlRegex) ?? [])];
	const entries = await extractEntriesFromText(input.text);
	if (input.kind) {
		for (const e of entries) {
			e.kind = input.kind;
		}
	}
	return { entries, urlCount: urls.length };
}

export async function runDiscordLinkSkill(input: {
	channelId: string;
}): Promise<SkillOutput> {
	const { ingestDiscordChannel } = await import("../adapters/discord.ts");
	const count = await ingestDiscordChannel(input.channelId);
	return { entries: [], urlCount: count };
}

export async function runTelegramLinkSkill(input: {
	days?: number;
}): Promise<SkillOutput> {
	const { ingestTelegramPosts } = await import("../adapters/telegram.ts");
	const count = await ingestTelegramPosts(input.days ?? 7);
	return { entries: [], urlCount: count };
}
