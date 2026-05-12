import { createAnthropic } from "@ai-sdk/anthropic";
import { env } from "@updatenight/env/server";
import type { Entry } from "@updatenight/types";
import { generateText } from "ai";

interface Message {
	content: string;
	role: "user" | "assistant";
}

interface ChatOptions {
	systemPrompt?: string;
}

export async function chat(
	messages: Message[],
	opts: ChatOptions = {}
): Promise<string> {
	const anthropic = createAnthropic({ apiKey: env.ANTHROPIC_KEY });
	// biome-ignore lint/suspicious/noExplicitAny: @ai-sdk/anthropic@1 returns LanguageModelV1, cast until upgrade
	const model = anthropic("claude-sonnet-4-5") as any;
	const { text } = await generateText({
		model,
		system:
			opts.systemPrompt ??
			"You are a helpful assistant for the Update Night AI dev tool catalog.",
		messages,
	});
	return text;
}

export interface ChatCitation {
	entryId: string;
	kind: string;
	slug: string;
}

export async function chatWithCatalog(
	query: string,
	entries: Pick<Entry, "_id" | "name" | "tagline" | "kind" | "slug">[]
): Promise<{ answer: string; citations: ChatCitation[] }> {
	const catalog = entries
		.map((e) => `- [${e.kind}/${e.slug}] ${e.name}: ${e.tagline}`)
		.join("\n");

	const answer = await chat([{ role: "user", content: query }], {
		systemPrompt: `You are a catalog assistant. Answer questions using only the following catalog entries. Cite entries by their [kind/slug] identifier. Never invent entries.\n\nCatalog:\n${catalog}`,
	});

	const citationRegex = /\[(tool|skill|mcp)\/([a-z0-9-]+)\]/g;
	const citations: ChatCitation[] = [];
	let match: RegExpExecArray | null;
	// biome-ignore lint/suspicious/noAssignInExpressions: standard regex exec loop
	while ((match = citationRegex.exec(answer)) !== null) {
		const [, kind, slug] = match;
		const entry = entries.find((e) => e.kind === kind && e.slug === slug);
		if (entry) {
			citations.push({
				entryId: entry._id,
				slug: entry.slug,
				kind: entry.kind,
			});
		}
	}

	return { answer, citations };
}
