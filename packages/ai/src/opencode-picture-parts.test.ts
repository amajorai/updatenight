import { describe, expect, it } from "bun:test";
import { openCodeMessages } from "./opencode-language-model.ts";
import { openCodeUserContent } from "./opencode-picture-parts.ts";

const picture = new Uint8Array([1, 2, 3]);

describe("a member's message for the OpenCode chat", () => {
	it("stays plain text without pictures", () => {
		expect(openCodeUserContent([{ type: "text", text: "Hello" }])).toBe(
			"Hello"
		);
	});

	it("carries pictures as data addresses after the text", () => {
		expect(
			openCodeMessages([
				{
					role: "user",
					content: [
						{ type: "text", text: "What is this?" },
						{ type: "file", data: picture, mediaType: "image/png" },
						{ type: "file", data: "AQID", mediaType: "image/jpeg" },
					],
				},
			])
		).toEqual([
			{
				role: "user",
				content: [
					{ type: "text", text: "What is this?" },
					{
						type: "image_url",
						image_url: { url: "data:image/png;base64,AQID" },
					},
					{
						type: "image_url",
						image_url: { url: "data:image/jpeg;base64,AQID" },
					},
				],
			},
		]);
	});

	it("sends pictures alone, and leaves other files out", () => {
		expect(
			openCodeUserContent([
				{ type: "file", data: picture, mediaType: "image/webp" },
			])
		).toEqual([
			{ type: "image_url", image_url: { url: "data:image/webp;base64,AQID" } },
		]);
		expect(
			openCodeUserContent([
				{ type: "text", text: "Read it" },
				{ type: "file", data: picture, mediaType: "application/pdf" },
			])
		).toBe("Read it");
	});
});
