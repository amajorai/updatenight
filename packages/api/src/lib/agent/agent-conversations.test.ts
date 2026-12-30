import { beforeEach, expect, mock, test } from "bun:test";
import type { SavedMessage } from "./agent-conversation-turns.ts";

const updateOne = mock(
	async (_filter: unknown, _update: unknown, _options: unknown) => ({})
);
mock.module("@updatenight/db", () => ({
	connectMongo: () => Promise.resolve(),
}));
mock.module("@updatenight/db/models/agent-conversation.model", () => ({
	AgentConversation: { updateOne },
}));

const { saveConversation } = await import("./agent-conversations.ts");

const messages: SavedMessage[] = [
	{ id: "one", role: "user", parts: [{ type: "text", text: "Hello" }] },
];

beforeEach(() => {
	updateOne.mockClear();
});

test("the first turn makes the conversation", async () => {
	await saveConversation("user", "chat-0001", messages);
	expect(updateOne.mock.calls[0]?.[2]).toEqual({ upsert: true });
});

test("a late save does not bring back a deleted conversation", async () => {
	await saveConversation("user", "chat-0001", messages, { create: false });
	expect(updateOne.mock.calls[0]?.[0]).toEqual({
		chatId: "chat-0001",
		userId: "user",
	});
	expect(updateOne.mock.calls[0]?.[2]).toEqual({ upsert: false });
});
