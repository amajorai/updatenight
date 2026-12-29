import type { LanguageModel } from "ai";

/**
 * A member's message as the OpenAI style chat request carries it: plain text,
 * or a list of text and pictures when it has some. A picture goes along as a
 * data address, so the provider fetches nothing.
 */

type ModelV3 = Extract<LanguageModel, { specificationVersion: "v3" }>;
type UserContent = Extract<
	Parameters<ModelV3["doStream"]>[0]["prompt"][number],
	{ role: "user" }
>["content"];
type FilePart = Extract<UserContent[number], { type: "file" }>;

export type OpenCodeUserContent =
	| string
	| (
			| { text: string; type: "text" }
			| { image_url: { url: string }; type: "image_url" }
	  )[];

function pictureUrl(part: FilePart): string | null {
	if (!part.mediaType.startsWith("image/")) {
		return null;
	}
	if (part.data instanceof URL) {
		return part.data.href;
	}
	const base64 =
		typeof part.data === "string"
			? part.data
			: Buffer.from(part.data).toString("base64");
	return `data:${part.mediaType};base64,${base64}`;
}

export function openCodeUserContent(content: UserContent): OpenCodeUserContent {
	const text = content
		.map((part) => (part.type === "text" ? part.text : ""))
		.join("");
	const urls = content.flatMap((part) => {
		const url = part.type === "file" ? pictureUrl(part) : null;
		return url ? [url] : [];
	});
	if (urls.length === 0) {
		return text;
	}
	return [
		...(text ? [{ type: "text" as const, text }] : []),
		...urls.map((url) => ({ type: "image_url" as const, image_url: { url } })),
	];
}
