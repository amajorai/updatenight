import { describe, expect, test } from "bun:test";
import {
	chatIdSchema,
	conversationTitle,
	decodeConversationCursor,
	encodeConversationCursor,
	MAX_SAVED_MESSAGES,
	MODEL_WINDOW_CHARACTERS,
	MODEL_WINDOW_MESSAGES,
	mergeTurn,
	messagesToSave,
	modelWindow,
	type SavedMessage,
	savedMessages,
} from "./agent-conversation-turns.ts";

function message(
	id: string,
	role: "assistant" | "user",
	text = id
): SavedMessage {
	return { id, role, parts: [{ type: "text", text }] };
}

describe("mergeTurn", () => {
	test("a new conversation takes what the page sent", () => {
		const incoming = [message("a", "user"), message("b", "assistant")];
		expect(mergeTurn([], incoming)).toEqual(incoming);
	});

	test("a new turn is added after the saved ones", () => {
		const saved = [message("a", "user"), message("b", "assistant")];
		expect(
			mergeTurn(saved, [message("c", "user")]).map((each) => each.id)
		).toEqual(["a", "b", "c"]);
	});

	test("an old page's whole history adds only its latest turn", () => {
		const saved = [message("a", "user"), message("b", "assistant")];
		const incoming = [
			message("a", "user", "edited on the page"),
			message("b", "assistant"),
			message("c", "user"),
		];
		const merged = mergeTurn(saved, incoming);
		expect(merged.map((each) => each.id)).toEqual(["a", "b", "c"]);
		expect(merged[0]?.parts).toEqual([{ type: "text", text: "a" }]);
	});

	test("Retry of a saved turn replaces it and the answer after it", () => {
		const saved = [
			message("a", "user"),
			message("b", "assistant"),
			message("c", "user"),
			message("d", "assistant"),
		];
		expect(
			mergeTurn(saved, [message("c", "user")]).map((each) => each.id)
		).toEqual(["a", "b", "c"]);
	});

	test("nothing sent keeps the saved conversation", () => {
		const saved = [message("a", "user")];
		expect(mergeTurn(saved, [])).toBe(saved);
	});
});

describe("modelWindow", () => {
	test("keeps at most the newest messages, starting at a member's turn", () => {
		const messages = Array.from({ length: MODEL_WINDOW_MESSAGES + 5 }, (_, i) =>
			message(`m${i}`, i % 2 === 0 ? "user" : "assistant")
		);
		const window = modelWindow(messages);
		expect(window.length).toBeLessThanOrEqual(MODEL_WINDOW_MESSAGES);
		expect(window[0]?.role).toBe("user");
		expect(window.at(-1)).toBe(messages.at(-1));
	});

	test("keeps the text within the limit but always the latest turn", () => {
		const long = "x".repeat(MODEL_WINDOW_CHARACTERS);
		const messages = [
			message("a", "user", long),
			message("b", "assistant", "short"),
			message("c", "user", long),
		];
		expect(modelWindow(messages).map((each) => each.id)).toEqual(["c"]);
	});

	test("stops before a message that would name too many actions", () => {
		const cards = (from: number, count: number): SavedMessage => ({
			id: `cards-${from}`,
			role: "assistant",
			parts: Array.from({ length: count }, (_, i) => ({
				type: "data-pending-action",
				data: { actionId: `action-${from + i}` },
			})),
		});
		const messages = [
			message("a", "user"),
			cards(0, 15),
			message("b", "user"),
			cards(15, 10),
			message("c", "user"),
		];
		expect(modelWindow(messages).map((each) => each.id)).toEqual([
			"b",
			"cards-15",
			"c",
		]);
	});
});

describe("messagesToSave", () => {
	test("leaves out empty messages and keeps the newest ones", () => {
		const empty: SavedMessage = { id: "empty", role: "assistant", parts: [] };
		const many = Array.from({ length: MAX_SAVED_MESSAGES + 3 }, (_, i) =>
			message(`m${i}`, "user")
		);
		const kept = messagesToSave([...many, empty]);
		expect(kept).toHaveLength(MAX_SAVED_MESSAGES);
		expect(kept.at(-1)?.id).toBe(`m${MAX_SAVED_MESSAGES + 2}`);
	});
});

describe("savedMessages", () => {
	test("reads only messages with the saved shape", () => {
		expect(
			savedMessages([
				message("a", "user"),
				{ id: "b", role: "system", parts: [] },
				{ id: "c", role: "user", parts: ["text"] },
				null,
			])
		).toEqual([message("a", "user")]);
		expect(savedMessages("not a list")).toEqual([]);
	});
});

describe("conversationTitle", () => {
	test("is the member's first words on one line", () => {
		expect(
			conversationTitle([
				message("a", "assistant", "Hello"),
				message("b", "user", "  Best\n vector   databases? "),
			])
		).toBe("Best vector databases?");
	});

	test("is cut at a word when long", () => {
		const title = conversationTitle([message("a", "user", "word ".repeat(40))]);
		expect(title.length).toBeLessThanOrEqual(80);
		expect(title.endsWith("word…")).toBe(true);
	});

	test("is New chat before the member writes", () => {
		expect(conversationTitle([])).toBe("New chat");
	});
});

describe("chat ids and cursors", () => {
	test("chat ids are short safe tokens", () => {
		expect(chatIdSchema.safeParse("aB3_-xyz9").success).toBe(true);
		expect(chatIdSchema.safeParse("short").success).toBe(false);
		expect(chatIdSchema.safeParse("has space in it").success).toBe(false);
		expect(chatIdSchema.safeParse({ $ne: null }).success).toBe(false);
	});

	test("a cursor reads back as it was written", () => {
		const cursor = {
			id: "a".repeat(24),
			updatedAt: new Date("2026-12-20T09:00:00.000Z"),
		};
		expect(decodeConversationCursor(encodeConversationCursor(cursor))).toEqual(
			cursor
		);
		expect(decodeConversationCursor("1.zz")).toBeNull();
	});
});
