import { describe, expect, it } from "bun:test";
import {
	CHAT_BUSY_MESSAGE,
	CHAT_GENERAL_MESSAGE,
	CHAT_INVALID_MESSAGE,
	CHAT_NETWORK_MESSAGE,
	CHAT_QUOTA_MESSAGE,
	CHAT_SIGN_IN_MESSAGE,
	CHAT_UNAVAILABLE_MESSAGE,
	describeChatError,
} from "./ai-chat-error";

const answer = (body: unknown) => new Error(JSON.stringify(body));

describe("describeChatError", () => {
	it("asks a signed-out visitor to sign in", () => {
		expect(describeChatError(answer({ error: "unauthorized" }))).toEqual({
			message: CHAT_SIGN_IN_MESSAGE,
			signIn: true,
		});
		expect(describeChatError(answer({ error: "Unauthorized" })).signIn).toBe(
			true
		);
	});

	it("names the quota, a busy stream and an unavailable server", () => {
		expect(
			describeChatError(answer({ error: "quota_exceeded", blurred: true }))
				.message
		).toBe(CHAT_QUOTA_MESSAGE);
		expect(
			describeChatError(answer({ error: "Chat capacity exhausted" })).message
		).toBe(CHAT_BUSY_MESSAGE);
		expect(
			describeChatError(
				answer({
					error: "AI chat is not available on this server.",
					reason: "chat_unavailable",
				})
			).message
		).toBe(CHAT_UNAVAILABLE_MESSAGE);
	});

	it("explains a refused message", () => {
		for (const error of [
			"invalid_request",
			"invalid_messages",
			"Chat body too large",
		]) {
			expect(describeChatError(answer({ error })).message).toBe(
				CHAT_INVALID_MESSAGE
			);
		}
	});

	it("tells a network failure from an unknown answer", () => {
		expect(describeChatError(new TypeError("Failed to fetch")).message).toBe(
			CHAT_NETWORK_MESSAGE
		);
		expect(describeChatError(new TypeError("Load failed")).message).toBe(
			CHAT_NETWORK_MESSAGE
		);
		expect(describeChatError(answer({ error: "something else" }))).toEqual({
			message: CHAT_GENERAL_MESSAGE,
			signIn: false,
		});
		expect(describeChatError(new Error("Internal Server Error")).message).toBe(
			CHAT_GENERAL_MESSAGE
		);
	});

	it("never shows the raw answer body", () => {
		for (const body of [
			{ error: "unauthorized" },
			{ error: "quota_exceeded" },
			{ error: "AI chat is temporarily unavailable." },
		]) {
			const { message } = describeChatError(answer(body));
			expect(message).not.toContain("{");
			expect(message).not.toContain('"error"');
		}
	});
});
