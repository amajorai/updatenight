/*
 * The rules for pictures in the AI chat, kept apart from React so they can be
 * tested on their own. The server checks every one of them again
 * (packages/api/src/routes/agent-pictures.ts).
 */

import { ApiError, isOfflineError } from "@/src/lib/api-error";
import type { ViewerItem } from "../media-lightbox/viewer-items";

export const CHAT_PICTURE_PART = "data-chat-picture";
export const CHAT_PICTURES_PATH = "/api/agent/pictures";
export const MAX_CHAT_PICTURES = 4;
/** What the server takes for one picture. */
export const MAX_PICTURE_BYTES = 8 * 1024 * 1024;
/** A picture is made this large at most before it goes up. */
export const MAX_PICTURE_SIDE = 2048;
export const PICTURE_TYPES: readonly string[] = [
	"image/jpeg",
	"image/png",
	"image/webp",
	"image/gif",
];

const PICTURE_ID = /^[a-f\d]{24}$/;
const TYPE_NAMES = "JPEG, PNG, WebP or GIF";

/** A stored picture as a message carries it. */
export interface ChatPictureData {
	height: number;
	id: string;
	width: number;
}

/** A picture above the field, from the moment it is picked. */
export type PendingPicture = {
	/** Tells pictures apart before the server has given them an id. */
	key: string;
	name: string;
	/** A local address of the picked file, for the thumbnail. */
	preview: string;
} & (
	| { progress: number; status: "uploading" }
	| { data: ChatPictureData; status: "ready" }
	| { error: string; status: "failed" }
);

/**
 * Splits picked, pasted or dropped files into the ones to upload and a
 * message about the rest, next to the `held` ones.
 */
export function pickPictures(
	files: readonly File[],
	held: number
): { accepted: File[]; problem: string | null } {
	const pictures = files.filter((file) => PICTURE_TYPES.includes(file.type));
	const accepted = pictures.slice(0, Math.max(MAX_CHAT_PICTURES - held, 0));
	const problems: string[] = [];
	if (pictures.length < files.length) {
		problems.push(`Only ${TYPE_NAMES} pictures can be added.`);
	}
	if (accepted.length < pictures.length) {
		problems.push(`A message holds up to ${MAX_CHAT_PICTURES} pictures.`);
	}
	return { accepted, problem: problems.length > 0 ? problems.join(" ") : null };
}

/** The size to draw a picture at so it fits, or null when it already does. */
export function smallerSize(
	width: number,
	height: number
): { height: number; width: number } | null {
	const longest = Math.max(width, height);
	if (longest <= MAX_PICTURE_SIDE) {
		return null;
	}
	const scale = MAX_PICTURE_SIDE / longest;
	return {
		height: Math.max(1, Math.round(height * scale)),
		width: Math.max(1, Math.round(width * scale)),
	};
}

/** Plain words for a failed upload; there can be more than one, so it is named. */
export function pictureProblem(error: unknown, name = "This picture"): string {
	if (isOfflineError(error) && error instanceof Error) {
		return error.message;
	}
	switch (error instanceof ApiError ? error.status : 0) {
		case 400:
		case 413:
			return `${name} could not be used. Pick a ${TYPE_NAMES} picture up to ${MAX_PICTURE_BYTES / (1024 * 1024)} MB.`;
		case 401:
			return "Sign in again to add pictures.";
		case 429:
			return "You have added many pictures. Try again later.";
		case 503:
			return "Pictures can't be added right now.";
		default:
			return `${name} did not upload. Remove it and try again.`;
	}
}

export function parsePictureData(value: unknown): ChatPictureData | null {
	if (typeof value !== "object" || value === null) {
		return null;
	}
	const { height, id, width } = value as Record<string, unknown>;
	return typeof id === "string" &&
		PICTURE_ID.test(id) &&
		typeof width === "number" &&
		width > 0 &&
		typeof height === "number" &&
		height > 0
		? { height, id, width }
		: null;
}

/** The message parts of the pictures that finished uploading, in order. */
export function pictureParts(
	pictures: readonly PendingPicture[]
): { data: ChatPictureData; type: typeof CHAT_PICTURE_PART }[] {
	return pictures.flatMap((picture) =>
		picture.status === "ready"
			? [{ data: picture.data, type: CHAT_PICTURE_PART }]
			: []
	);
}

/** The pictures of a message, as the site's viewer takes them. */
export function messagePictures(
	message: { parts: readonly { data?: unknown; type: string }[] },
	origin: string
): ViewerItem[] {
	const pictures = message.parts.flatMap((part) => {
		const data =
			part.type === CHAT_PICTURE_PART ? parsePictureData(part.data) : null;
		return data ? [data] : [];
	});
	return pictures.map(({ height, id, width }, index) => ({
		alt:
			pictures.length > 1
				? `Your picture ${index + 1} of ${pictures.length}`
				: "Your picture",
		height,
		id: `${id}-${index}`,
		kind: "image",
		src: `${origin}${CHAT_PICTURES_PATH}/${id}`,
		width,
	}));
}
