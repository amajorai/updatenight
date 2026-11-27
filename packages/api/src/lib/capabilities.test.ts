import { describe, expect, it } from "bun:test";
import {
	CHAT_UNAVAILABLE,
	chatAvailable,
	getCapabilities,
	SEMANTIC_SEARCH_UNAVAILABLE,
	semanticSearchAvailable,
} from "./capabilities.ts";

describe("capabilities of a deployment", () => {
	it("turns chat and semantic search off when nothing is configured", () => {
		expect(getCapabilities({})).toEqual({ chat: false, semanticSearch: false });
	});

	it("turns chat on with a provider key", () => {
		expect(chatAvailable({ GOOGLE_GENERATIVE_AI_API_KEY: "key" })).toBe(true);
	});

	it("needs both the provider key and the vector store for semantic search", () => {
		expect(
			semanticSearchAvailable({ GOOGLE_GENERATIVE_AI_API_KEY: "key" })
		).toBe(false);
		expect(semanticSearchAvailable({ POSTGRES_URL: "postgres://x/y" })).toBe(
			false
		);
		expect(
			getCapabilities({
				GOOGLE_GENERATIVE_AI_API_KEY: "key",
				POSTGRES_URL: "postgres://x/y",
			})
		).toEqual({ chat: true, semanticSearch: true });
	});

	it("reads an empty or blank setting as missing", () => {
		for (const blank of ["", " ", "\t\n"]) {
			expect(
				getCapabilities({
					GOOGLE_GENERATIVE_AI_API_KEY: blank,
					POSTGRES_URL: "postgres://x/y",
				})
			).toEqual({ chat: false, semanticSearch: false });
		}
	});

	it("says nothing about keys or providers in what clients see", () => {
		const visible = JSON.stringify([
			getCapabilities({
				GOOGLE_GENERATIVE_AI_API_KEY: "secret-key-value",
				POSTGRES_URL: "postgres://user:password@host/db",
			}),
			CHAT_UNAVAILABLE,
			SEMANTIC_SEARCH_UNAVAILABLE,
		]);

		for (const hidden of [
			"secret-key-value",
			"password",
			"GOOGLE",
			"POSTGRES",
			"API_KEY",
			"Gemini",
		]) {
			expect(visible).not.toContain(hidden);
		}
		expect(CHAT_UNAVAILABLE.reason).toBe("chat_unavailable");
		expect(SEMANTIC_SEARCH_UNAVAILABLE.reason).toBe(
			"semantic_search_unavailable"
		);
	});
});
