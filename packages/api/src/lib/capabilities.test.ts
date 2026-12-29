import { describe, expect, it } from "bun:test";
import {
	CHAT_UNAVAILABLE,
	chatAvailable,
	chatProvider,
	getCapabilities,
	semanticSearchAvailable,
} from "./capabilities.ts";

describe("capabilities of a deployment", () => {
	it("turns chat and semantic search off when nothing is configured", () => {
		expect(getCapabilities({})).toEqual({
			chat: false,
			proDiscord: false,
			semanticSearch: false,
		});
	});

	it("turns chat on with a provider key", () => {
		expect(chatAvailable({ GOOGLE_GENERATIVE_AI_API_KEY: "key" })).toBe(true);
	});

	it("asks OpenCode for chat when its key is set, Google only without it", () => {
		expect(chatProvider({})).toBeNull();
		expect(chatProvider({ GOOGLE_GENERATIVE_AI_API_KEY: "key" })).toBe(
			"google"
		);
		expect(chatProvider({ OPENCODE_API_KEY: "key" })).toBe("opencode");
		expect(
			chatProvider({
				GOOGLE_GENERATIVE_AI_API_KEY: "key",
				OPENCODE_API_KEY: "key",
			})
		).toBe("opencode");
		expect(
			chatProvider({
				GOOGLE_GENERATIVE_AI_API_KEY: "key",
				OPENCODE_API_KEY: " ",
			})
		).toBe("google");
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
		).toEqual({ chat: true, proDiscord: false, semanticSearch: true });
	});

	it("takes the OpenCode key as the provider of embeddings and chat", () => {
		expect(semanticSearchAvailable({ OPENCODE_API_KEY: "key" })).toBe(false);
		expect(chatAvailable({ OPENCODE_API_KEY: "key" })).toBe(true);
		expect(
			getCapabilities({
				OPENCODE_API_KEY: "key",
				POSTGRES_URL: "postgres://x/y",
			})
		).toEqual({ chat: true, proDiscord: false, semanticSearch: true });
		expect(
			getCapabilities({
				OPENCODE_API_KEY: "  ",
				POSTGRES_URL: "postgres://x/y",
			})
		).toEqual({ chat: false, proDiscord: false, semanticSearch: false });
	});

	it("offers the Discord group of Pro only with its switch and settings", () => {
		const settings = {
			CORS_ORIGIN: "https://updatenight.example",
			DISCORD_PRO_BOT_TOKEN: "bot-token-value",
			DISCORD_PRO_CLIENT_ID: "111111111111111111",
			DISCORD_PRO_CLIENT_SECRET: "s".repeat(32),
			DISCORD_PRO_ENABLED: "true",
			DISCORD_PRO_GUILD_ID: "222222222222222222",
			DISCORD_PRO_ROLE_ID: "333333333333333333",
		};
		expect(getCapabilities(settings).proDiscord).toBe(true);
		expect(
			getCapabilities({ ...settings, DISCORD_PRO_ENABLED: "false" }).proDiscord
		).toBe(false);
		expect(
			getCapabilities({ ...settings, DISCORD_PRO_BOT_TOKEN: "" }).proDiscord
		).toBe(false);
	});

	it("reads an empty or blank setting as missing", () => {
		for (const blank of ["", " ", "\t\n"]) {
			expect(
				getCapabilities({
					GOOGLE_GENERATIVE_AI_API_KEY: blank,
					POSTGRES_URL: "postgres://x/y",
				})
			).toEqual({ chat: false, proDiscord: false, semanticSearch: false });
		}
	});

	it("says nothing about keys or providers in what clients see", () => {
		const visible = JSON.stringify([
			getCapabilities({
				GOOGLE_GENERATIVE_AI_API_KEY: "secret-key-value",
				POSTGRES_URL: "postgres://user:password@host/db",
			}),
			CHAT_UNAVAILABLE,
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
	});
});
