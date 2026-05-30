import type { Entry } from "@updatenight/types";
import { queryText } from "./claude-query.ts";

interface Message {
	content: string;
	role: "user" | "assistant";
}

interface ChatOptions {
	systemPrompt?: string;
}

const CHAT_TIMEOUT_MS = 30_000;

export async function chat(
	messages: Message[],
	opts: ChatOptions = {}
): Promise<string> {
	const systemPrompt =
		opts.systemPrompt ??
		"You are a helpful assistant for the Update Night AI dev tool catalog.";
	const prompt = messages
		.map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`)
		.join("\n");
	const { text } = await queryText(prompt, systemPrompt, CHAT_TIMEOUT_MS);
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
