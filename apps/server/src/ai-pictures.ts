import { chatPictureIds } from "@updatenight/api/agent-picture-data";
import type { ChatPictureFile } from "@updatenight/api/agent-pictures";
import type { ChatRequest } from "./ai-history.ts";

/**
 * The pictures of the chat route. A message names pictures by id only; what
 * is behind an id is read with the signed-in member and the chat it was added
 * to, so an id from anybody else or from another chat is refused. The
 * storage code loads when a message has pictures.
 */

type ChatMessages = ChatRequest["messages"];

async function store() {
	return await import("@updatenight/api/agent-pictures");
}

/**
 * Why the pictures of a new turn cannot be sent, or null when they can. A
 * chat without an id is not saved, so it has no pictures.
 */
export async function pictureRefusal(
	userId: string,
	chatId: string | null,
	incoming: ChatMessages
): Promise<"invalid_pictures" | "pictures_unavailable" | null> {
	const ids = chatPictureIds(incoming);
	if (ids.length === 0) {
		return null;
	}
	const { chatPicturesOn, picturesInChat } = await store();
	if (!chatPicturesOn()) {
		return "pictures_unavailable";
	}
	return chatId && (await picturesInChat(userId, chatId, ids))
		? null
		: "invalid_pictures";
}

/** Notes that the saved chat carries the pictures of a new turn. */
export async function keepSentPictures(
	userId: string,
	chatId: string,
	incoming: ChatMessages
): Promise<void> {
	const ids = chatPictureIds(incoming);
	if (ids.length > 0) {
		const { keepPictures } = await store();
		await keepPictures(userId, chatId, ids);
	}
}

/**
 * The files of the newest pictures the model reads. The chat answers without
 * them if the storage fails; the model is then told it cannot see them.
 */
export async function pictureFiles(
	userId: string,
	chatId: string | null,
	messages: ChatMessages
): Promise<Map<string, ChatPictureFile>> {
	const ids = chatPictureIds(messages);
	if (!chatId || ids.length === 0) {
		return new Map();
	}
	try {
		const { picturesForModel } = await store();
		return await picturesForModel(userId, chatId, ids);
	} catch (error) {
		console.error("[/ai] could not read the pictures:", error);
		return new Map();
	}
}
