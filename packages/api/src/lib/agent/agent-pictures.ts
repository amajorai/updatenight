import { DeleteObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { chatAvailable } from "../capabilities.ts";
import type { CheckedImage } from "../image-upload/image-upload.ts";
import {
	newImageKey,
	openR2Bucket,
	putR2File,
	type R2Bucket,
} from "../r2-storage.ts";
import type { ChatPictureData } from "./agent-picture-data.ts";

/**
 * The pictures members add to their AI chats. They are private, so they do
 * not go into the site's public bucket: CHAT_IMAGES_BUCKET names a bucket
 * without a public address, and only the member's own requests read from it.
 * Every call takes the member's id from the session; a picture that is not
 * theirs reads as missing.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
/** The most pictures a member adds in a day. */
export const MAX_PICTURES_PER_DAY = 60;
/** The most pictures, and bytes of them, one answer reads; newest first. */
export const MAX_MODEL_PICTURES = 4;
export const MAX_MODEL_PICTURE_BYTES = 10 * 1024 * 1024;
/** How many forgotten uploads one new upload clears away. */
const SWEEP = 10;

type EnvSource = Record<string, string | undefined>;

interface PictureRow {
	_id: { toString(): string };
	bytes: number;
	height: number;
	key: string;
	type: string;
	width: number;
}

/** A stored picture, ready to answer with or to hand to the model. */
export interface ChatPictureFile {
	bytes: Uint8Array<ArrayBuffer>;
	mediaType: string;
}

/** The private bucket, or null when it is not set or is the public one. */
function openChatBucket(source: EnvSource = process.env): R2Bucket | null {
	const name = source.CHAT_IMAGES_BUCKET?.trim();
	if (!name || name === source.R2_BUCKET?.trim()) {
		return null;
	}
	return openR2Bucket({ ...source, R2_BUCKET: name });
}

/**
 * Whether members can add pictures: CHAT_IMAGES_ENABLED is exactly "true",
 * chat has a model, and the private bucket is set. The switch also says that
 * the chat model (CHAT_MODEL) reads pictures, which no setting can tell.
 * Pictures in saved chats show either way.
 */
export function chatPicturesOn(source: EnvSource = process.env): boolean {
	return (
		source.CHAT_IMAGES_ENABLED === "true" &&
		chatAvailable(source) &&
		openChatBucket(source) !== null
	);
}

async function collection() {
	const [{ connectMongo }, { ChatPicture }] = await Promise.all([
		import("@updatenight/db"),
		import("@updatenight/db/models/chat-picture.model"),
	]);
	await connectMongo();
	return ChatPicture;
}

const errorName = (error: unknown) =>
	error instanceof Error ? error.name : "unknown";

/** Removes the files, then the records of the files that are gone. */
async function removeRows(rows: PictureRow[]): Promise<void> {
	const bucket = openChatBucket();
	if (!bucket || rows.length === 0) {
		return;
	}
	const ChatPicture = await collection();
	await Promise.all(
		rows.map(async (row) => {
			try {
				await bucket.client.send(
					new DeleteObjectCommand({ Bucket: bucket.bucket, Key: row.key })
				);
				await ChatPicture.deleteOne({ _id: row._id });
			} catch (error) {
				console.error("[chat pictures] delete failed:", errorName(error));
			}
		})
	);
}

/** Clears the member's uploads that no message ever carried. */
async function sweepUnsent(userId: string, now: Date): Promise<void> {
	const ChatPicture = await collection();
	const rows = (await ChatPicture.find({
		createdAt: { $lt: new Date(now.getTime() - DAY_MS) },
		sentAt: null,
		userId,
	})
		.limit(SWEEP)
		.lean()) as PictureRow[];
	await removeRows(rows);
}

/**
 * Stores a checked picture for one chat of the member. "limit" after too many
 * in a day, "storage" when the bucket refuses it. The record comes first, so
 * uploads at the same moment count each other.
 */
export async function savePicture(
	userId: string,
	chatId: string,
	image: CheckedImage
): Promise<ChatPictureData | "limit" | "storage"> {
	const bucket = openChatBucket();
	if (!bucket) {
		return "storage";
	}
	const now = new Date();
	await sweepUnsent(userId, now);
	const ChatPicture = await collection();
	const file = new File([image.bytes], "picture", { type: image.type });
	const key = newImageKey(`chat/${userId}`, file);
	const row = (await ChatPicture.create({
		bytes: image.bytes.length,
		chatId,
		createdAt: now,
		height: image.height,
		key,
		sentAt: null,
		type: image.type,
		userId,
		width: image.width,
	})) as PictureRow;
	const today = await ChatPicture.countDocuments({
		createdAt: { $gte: new Date(now.getTime() - DAY_MS) },
		userId,
	});
	const over = today > MAX_PICTURES_PER_DAY;
	if (over || !(await putR2File(bucket, key, file, "[chat pictures] upload"))) {
		await ChatPicture.deleteOne({ _id: row._id });
		return over ? "limit" : "storage";
	}
	return { height: image.height, id: String(row._id), width: image.width };
}

async function readFile(
	bucket: R2Bucket,
	row: PictureRow
): Promise<ChatPictureFile | null> {
	try {
		const object = await bucket.client.send(
			new GetObjectCommand({ Bucket: bucket.bucket, Key: row.key })
		);
		const bytes = await object.Body?.transformToByteArray();
		return bytes ? { bytes: new Uint8Array(bytes), mediaType: row.type } : null;
	} catch (error) {
		console.error("[chat pictures] read failed:", errorName(error));
		return null;
	}
}

/** Whether the member has a picture by that id. */
export async function ownsPicture(
	userId: string,
	id: string
): Promise<boolean> {
	const ChatPicture = await collection();
	return (await ChatPicture.findOne({ _id: id, userId }).lean()) !== null;
}

/** One picture of the member, or null when they have none by that id. */
export async function readPicture(
	userId: string,
	id: string
): Promise<ChatPictureFile | null> {
	const bucket = openChatBucket();
	const ChatPicture = await collection();
	const row = (await ChatPicture.findOne({
		_id: id,
		userId,
	}).lean()) as PictureRow | null;
	return bucket && row ? await readFile(bucket, row) : null;
}

/** Removes a picture the member took off before sending it. */
export async function discardPicture(
	userId: string,
	id: string
): Promise<boolean> {
	const ChatPicture = await collection();
	const row = (await ChatPicture.findOne({
		_id: id,
		sentAt: null,
		userId,
	}).lean()) as PictureRow | null;
	if (!row) {
		return false;
	}
	await removeRows([row]);
	return true;
}

/** Whether every picture is the member's and was added to this chat. */
export async function picturesInChat(
	userId: string,
	chatId: string,
	ids: string[]
): Promise<boolean> {
	if (ids.length === 0) {
		return true;
	}
	const ChatPicture = await collection();
	const found = await ChatPicture.countDocuments({
		_id: { $in: ids },
		chatId,
		userId,
	});
	return found === ids.length;
}

/** Notes that a saved message carries the pictures, so they stay. */
export async function keepPictures(
	userId: string,
	chatId: string,
	ids: string[]
): Promise<void> {
	if (ids.length === 0) {
		return;
	}
	const ChatPicture = await collection();
	await ChatPicture.updateMany(
		{ _id: { $in: ids }, chatId, userId },
		{ $set: { sentAt: new Date() } }
	);
}

/**
 * The files of the newest pictures of a chat for the model, by id. `ids`
 * come newest first. What is over the limits, or gone, is left out, and the
 * model is told that it cannot see it.
 */
export async function picturesForModel(
	userId: string,
	chatId: string,
	ids: string[]
): Promise<Map<string, ChatPictureFile>> {
	const files = new Map<string, ChatPictureFile>();
	const bucket = openChatBucket();
	const wanted = ids.slice(0, MAX_MODEL_PICTURES);
	if (!(bucket && wanted.length > 0 && chatPicturesOn())) {
		return files;
	}
	const ChatPicture = await collection();
	const rows = (await ChatPicture.find({
		_id: { $in: wanted },
		chatId,
		userId,
	}).lean()) as PictureRow[];
	const byId = new Map(rows.map((row) => [String(row._id), row]));
	const chosen: PictureRow[] = [];
	let bytes = 0;
	for (const id of wanted) {
		const row = byId.get(id);
		if (row && bytes + row.bytes <= MAX_MODEL_PICTURE_BYTES) {
			bytes += row.bytes;
			chosen.push(row);
		}
	}
	await Promise.all(
		chosen.map(async (row) => {
			const file = await readFile(bucket, row);
			if (file) {
				files.set(String(row._id), file);
			}
		})
	);
	return files;
}

/**
 * Removes the pictures of a chat its member deleted. They count as unsent
 * first, so one the storage did not remove now goes with a later sweep.
 */
export async function deleteChatPictures(
	userId: string,
	chatId: string
): Promise<void> {
	const ChatPicture = await collection();
	await ChatPicture.updateMany({ chatId, userId }, { $set: { sentAt: null } });
	const rows = (await ChatPicture.find({
		chatId,
		userId,
	}).lean()) as PictureRow[];
	await removeRows(rows);
}
