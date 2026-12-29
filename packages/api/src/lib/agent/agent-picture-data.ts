import { z } from "zod";

/**
 * A picture in a chat message: the id of a stored upload and its size, for
 * the space it takes on the page. The browser never gives an address; the
 * server finds the picture by its id and the signed-in member. No database
 * here.
 */

export const CHAT_PICTURE_PART = "data-chat-picture";
/** The most pictures one message carries. */
export const MAX_MESSAGE_PICTURES = 4;
const MAX_SIDE = 16_384;

const side = z.number().int().min(1).max(MAX_SIDE);

export const chatPictureDataSchema = z.strictObject({
	height: side,
	id: z.string().regex(/^[a-f\d]{24}$/, "Not a picture id"),
	width: side,
});
export type ChatPictureData = z.infer<typeof chatPictureDataSchema>;

/** Every picture the member's messages name, newest message first. */
export function chatPictureIds(
	messages: { parts: { data?: unknown; type: string }[]; role: string }[]
): string[] {
	const ids = new Set<string>();
	for (const message of messages.toReversed()) {
		if (message.role !== "user") {
			continue;
		}
		for (const part of message.parts) {
			if (part.type === CHAT_PICTURE_PART) {
				const data = chatPictureDataSchema.safeParse(part.data);
				if (data.success) {
					ids.add(data.data.id);
				}
			}
		}
	}
	return [...ids];
}
