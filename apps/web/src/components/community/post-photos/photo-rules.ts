/*
 * The rules for photos in the composer, kept apart from React so they can be
 * tested on their own. The server checks every one of them again.
 */

import type { PostDraftPhoto } from "@updatenight/types";
import { ApiError, isOfflineError } from "@/src/lib/api-error";

export const MAX_PHOTOS_PER_POST = 4;
export const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
export const PHOTO_ALT_MAX_LENGTH = 200;
export const ACCEPTED_PHOTO_TYPES = [
	"image/jpeg",
	"image/png",
	"image/webp",
	"image/gif",
] as const;
const LINE_BREAK = /[\r\n]+/;
const ADDRESS = /^[a-z]+:\S+$/i;
/** The `accept` list of the file picker. */
export const PHOTO_ACCEPT = ACCEPTED_PHOTO_TYPES.join(",");
export const PHOTO_UPLOAD_PATH = "/api/community/feed/attachments";
/** Said when a draft comes back without a photo it had. */
export const LOST_PHOTO =
	"A photo that had not finished uploading was not kept. Add it again.";

const MAX_PHOTO_MEGABYTES = MAX_PHOTO_BYTES / (1024 * 1024);
const WEB_URL = /^https?:\/\//i;
const TYPE_NAMES = "JPEG, PNG, WebP or GIF";

/** What the server answers for a stored upload. */
export interface UploadedPhoto {
	height: number;
	id: string;
	url: string;
	width: number;
}

/** Where the upload of a photo stands. */
export type PhotoStatus =
	/** `progress` runs from 0 to 1 as the file goes up. */
	| { progress: number; status: "uploading" }
	/** `saved` when a draft of the account holds it, `url` where it is shown. */
	| { id: string; saved?: boolean; status: "ready"; url?: string }
	| { error: string; status: "failed" };

/** A photo in the composer, from the moment it is picked. */
export type PendingPhoto = {
	alt: string;
	/** Tells photos apart before the server has given them an id. */
	key: string;
	name: string;
	/** A local address of the picked file, for the thumbnail. */
	preview: string;
} & PhotoStatus;

/** An uploaded photo as a draft keeps it. */
export interface KeptPhoto extends PostDraftPhoto {
	/** A draft of the account holds it too, so removing it here keeps the file. */
	saved?: boolean;
}

/** One photo as `POST /community/feed` takes it. */
export interface PostAttachmentInput {
	alt?: string;
	id: string;
}

function isAcceptedType(type: string): boolean {
	return ACCEPTED_PHOTO_TYPES.some((accepted) => accepted === type);
}

function roomMessage(room: number, left: number): string {
	if (room <= 0) {
		return `A post holds up to ${MAX_PHOTOS_PER_POST} photos. Remove one to add another.`;
	}
	return `A post holds up to ${MAX_PHOTOS_PER_POST} photos, so ${left} ${left === 1 ? "was" : "were"} left out.`;
}

/**
 * Splits picked, pasted or dropped files into the ones to upload and a
 * message about the rest: a type that is not a photo, a file over the size
 * limit, or more photos than a post holds next to the `held` ones.
 */
export function pickPhotos(
	files: readonly File[],
	held: number
): { accepted: File[]; problem: string | null } {
	const room = MAX_PHOTOS_PER_POST - held;
	const accepted: File[] = [];
	const problems: string[] = [];
	let left = 0;
	for (const file of files) {
		if (!isAcceptedType(file.type)) {
			problems.push(`${file.name} is not a ${TYPE_NAMES} photo.`);
		} else if (file.size > MAX_PHOTO_BYTES) {
			problems.push(`${file.name} is over ${MAX_PHOTO_MEGABYTES} MB.`);
		} else if (accepted.length < room) {
			accepted.push(file);
		} else {
			left += 1;
		}
	}
	if (left > 0) {
		problems.push(roomMessage(room, left));
	}
	return { accepted, problem: problems.length > 0 ? problems.join(" ") : null };
}

/** The files a paste or a drop carries, if any. */
export function filesOf(data: DataTransfer | null): File[] {
	return data ? Array.from(data.files) : [];
}

/**
 * The photos of a paste. Cells of a table and slides come with their words
 * and a picture of them: the words are meant, so there are no photos. A file
 * copied from a folder may come with its own name as the words, and a photo
 * copied from a page with its address.
 */
export function pastedPhotos(
	data: Pick<DataTransfer, "files" | "getData">
): File[] {
	const files = Array.from(data.files);
	const names = new Set(files.map((file) => file.name));
	const words = data
		.getData("text/plain")
		.split(LINE_BREAK)
		.map((line) => line.trim())
		.some((line) => line && !names.has(line) && !ADDRESS.test(line));
	return words ? [] : files;
}

/** True while a drag carries files, so the composer can take the drop. */
export function carriesFiles(data: DataTransfer | null): boolean {
	return Boolean(data?.types.includes("Files"));
}

/** Plain words for a failed upload. */
export function uploadProblem(error: unknown): string {
	if (isOfflineError(error) && error instanceof Error) {
		return error.message;
	}
	const status = error instanceof ApiError ? error.status : 0;
	switch (status) {
		case 400:
		case 413:
			return `This file could not be used. Pick a ${TYPE_NAMES} photo up to ${MAX_PHOTO_MEGABYTES} MB.`;
		case 401:
			return "Sign in again to add photos.";
		case 409:
			return "Set up your public profile before adding photos.";
		case 429:
			return "You have added many photos in a short time. Try again later.";
		case 503:
			return "Photo uploads are not available right now.";
		default:
			return "The photo did not upload. Remove it and try again.";
	}
}

/** Whether an address still works after a reload; a `blob:` one does not. */
export function isWebUrl(value: unknown): value is string {
	return typeof value === "string" && WEB_URL.test(value);
}

/**
 * The photos a draft can keep, in order, and whether it had one it cannot:
 * the file of an unfinished or failed upload is gone after a reload.
 */
export function keptPhotosOf(photos: readonly PendingPhoto[]): {
	kept: KeptPhoto[];
	lost: boolean;
} {
	const kept: KeptPhoto[] = [];
	for (const photo of photos) {
		if (photo.status === "ready" && isWebUrl(photo.url)) {
			const { alt, id, name, saved } = photo;
			kept.push({ alt, id, name, url: photo.url, ...(saved && { saved }) });
		}
	}
	return { kept, lost: kept.length < photos.length };
}

/** The photos with one moved a place to the front (-1) or the end (1). */
export function movePhoto(
	photos: readonly PendingPhoto[],
	key: string,
	step: -1 | 1
): PendingPhoto[] {
	const list = [...photos];
	const from = list.findIndex((photo) => photo.key === key);
	const to = from + step;
	const moved = list[from];
	const other = list[to];
	if (moved && other) {
		list[from] = other;
		list[to] = moved;
	}
	return list;
}

/** The uploaded photos as the post sends them, in the order they show. */
export function attachmentsOf(
	photos: readonly PendingPhoto[]
): PostAttachmentInput[] {
	const attachments: PostAttachmentInput[] = [];
	for (const photo of photos) {
		if (photo.status !== "ready") {
			continue;
		}
		const alt = photo.alt.trim();
		attachments.push(alt ? { alt, id: photo.id } : { id: photo.id });
	}
	return attachments;
}
