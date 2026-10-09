import { z } from "zod";

export const chatMessagePart = z.discriminatedUnion("type", [
	z
		.object({
			type: z.literal("text"),
			text: z.string().max(8000),
			state: z.enum(["streaming", "done"]).optional(),
			providerMetadata: z
				.record(z.string(), z.record(z.string(), z.json()))
				.optional(),
		})
		.strict(),
	z
		.object({
			type: z.literal("reasoning"),
			text: z.string().max(8000),
			state: z.enum(["streaming", "done"]).optional(),
			providerMetadata: z
				.record(z.string(), z.record(z.string(), z.json()))
				.optional(),
		})
		.strict(),
	z.object({ type: z.literal("step-start") }).strict(),
]);
export const chatInput = z
	.object({
		messages: z
			.array(
				z
					.object({
						id: z.string().max(200),
						role: z.enum(["user", "assistant"]),
						parts: z.array(chatMessagePart).min(1).max(16),
					})
					.strict()
			)
			.min(1)
			.max(32),
	})
	.passthrough()
	.refine(
		(body) =>
			body.messages.reduce(
				(total, message) =>
					total +
					message.parts.reduce(
						(size, part) => size + ("text" in part ? part.text.length : 0),
						0
					),
				0
			) <= 64_000,
		"Chat history is too large"
	);

const active = new Map<string, number>();
let totalActive = 0;
export function reserveChatStream(userId: string): (() => void) | null {
	const count = active.get(userId) ?? 0;
	if (count >= 2 || totalActive >= 16) {
		return null;
	}
	active.set(userId, count + 1);
	totalActive++;
	let released = false;
	return () => {
		if (released) {
			return;
		}
		released = true;
		totalActive--;
		const remaining = (active.get(userId) ?? 1) - 1;
		if (remaining) {
			active.set(userId, remaining);
		} else {
			active.delete(userId);
		}
	};
}
