import { expect, test } from "bun:test";
import { convertToModelMessages } from "ai";
import { chatInput, reserveChatStream } from "./ai-security";

test("ordinary streamed UI history remains convertible and privileged or oversized representations are rejected", async () => {
	const parsed = chatInput.parse({
		messages: [
			{ id: "user", role: "user", parts: [{ type: "text", text: "Hello" }] },
			{
				id: "assistant",
				role: "assistant",
				parts: [
					{ type: "step-start" },
					{
						type: "text",
						text: "Hi",
						state: "done",
						providerMetadata: { google: { thoughtSignature: "signature" } },
					},
				],
			},
		],
	});
	const converted = await convertToModelMessages(parsed.messages);
	expect(converted.map((message) => message.role)).toEqual([
		"user",
		"assistant",
	]);
	const message = {
		id: "bad",
		role: "user",
		parts: [{ type: "text", text: "x" }],
	};
	expect(
		chatInput.safeParse({ messages: [{ ...message, role: "system" }] }).success
	).toBe(false);
	expect(
		chatInput.safeParse({
			messages: [
				{
					...message,
					parts: [{ type: "file", url: "http://private.invalid" }],
				},
			],
		}).success
	).toBe(false);
	expect(
		chatInput.safeParse({
			messages: [
				{ ...message, parts: [{ type: "text", text: "x".repeat(8001) }] },
			],
		}).success
	).toBe(false);
	expect(
		chatInput.safeParse({ messages: Array.from({ length: 33 }, () => message) })
			.success
	).toBe(false);
	expect(
		chatInput.safeParse({
			messages: Array.from({ length: 9 }, () => ({
				...message,
				parts: [{ type: "text", text: "x".repeat(8000) }],
			})),
		}).success
	).toBe(false);
});

test("stream admission bounds each user and releases reservations exactly once", () => {
	const first = reserveChatStream("one");
	const second = reserveChatStream("one");
	expect(first).not.toBeNull();
	expect(second).not.toBeNull();
	expect(reserveChatStream("one")).toBeNull();
	first?.();
	first?.();
	const replacement = reserveChatStream("one");
	expect(replacement).not.toBeNull();
	expect(reserveChatStream("one")).toBeNull();
	second?.();
	replacement?.();
	const reservations = Array.from({ length: 16 }, (_, index) =>
		reserveChatStream(`user-${index}`)
	);
	expect(reservations.every(Boolean)).toBe(true);
	expect(reserveChatStream("seventeenth")).toBeNull();
	for (const release of reservations) {
		release?.();
	}
	const ordinary = reserveChatStream("one");
	expect(ordinary).not.toBeNull();
	ordinary?.();
});
