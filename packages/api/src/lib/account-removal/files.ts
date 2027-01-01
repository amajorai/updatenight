import { accountId, heldAs } from "@updatenight/db/account-removal";
import { soloTeamsOf } from "@updatenight/db/account-removal-teams";
import { deleteChatPictures } from "../agent/agent-pictures.ts";
import { connectedDb } from "../connected-db.ts";
import { ownImageKey } from "../own-image-key.ts";
import {
	deleteR2Object,
	openPublicR2Bucket,
	type PublicR2Bucket,
	type R2Env,
} from "../r2-storage.ts";

/** Files deleted at the same time. */
const AT_ONCE = 10;

interface StoredUpload {
	_id: unknown;
	/** Its name once no post shows it (hidden-photos.ts). */
	hiddenKey?: string | null;
	key: string;
}

/** The bucket, or an error: a file nobody can reach must not be forgotten. */
function bucketFor(env: R2Env): PublicR2Bucket {
	const bucket = openPublicR2Bucket(env);
	if (!bucket) {
		throw new Error("The storage for pictures is not set up");
	}
	return bucket;
}

/** The own profile picture and the logos of teams nobody else is in. */
async function removePictures(userId: string, env: R2Env): Promise<void> {
	const publicUrl = env.R2_PUBLIC_URL;
	if (!publicUrl) {
		return;
	}
	const { client, User } = await connectedDb();
	const user = await User.findById(userId)
		.select("image")
		.lean<{ image?: string | null } | null>();
	const keys = [ownImageKey(user?.image, publicUrl, `avatars/${userId}`)];
	const database = client.db();
	for (const teamId of await soloTeamsOf(database, userId)) {
		const itself: Record<string, unknown> = { _id: heldAs(teamId) };
		const teams = await database
			.collection("organization")
			.find(itself)
			.toArray();
		for (const team of teams) {
			keys.push(ownImageKey(team.logo, publicUrl, `org-logos/${teamId}`));
		}
	}
	for (const key of keys) {
		if (key) {
			await deleteR2Object(bucketFor(env), key);
		}
	}
}

/** Photos for posts. Each row goes after its file, never before. */
async function removePostPhotos(userId: string, env: R2Env): Promise<void> {
	const { PostUpload } = await connectedDb();
	const uploads = await PostUpload.find({ userId })
		.select("_id hiddenKey key")
		.lean<StoredUpload[]>();
	for (let start = 0; start < uploads.length; start += AT_ONCE) {
		const bucket = bucketFor(env);
		await Promise.all(
			uploads
				.slice(start, start + AT_ONCE)
				.map(async ({ _id, hiddenKey, key }) => {
					await deleteR2Object(bucket, key);
					if (hiddenKey) {
						await deleteR2Object(bucket, hiddenKey);
					}
					await PostUpload.deleteOne({ _id, userId });
				})
		);
	}
}

/** Pictures sent to the assistant. */
async function removeChatPictures(userId: string): Promise<void> {
	const { ChatPicture } = await import(
		"@updatenight/db/models/chat-picture.model"
	);
	const chats: string[] = await ChatPicture.distinct("chatId", { userId });
	for (const chatId of chats) {
		await deleteChatPictures(userId, chatId);
	}
	// A picture the storage did not delete keeps its row.
	if (await ChatPicture.exists({ userId })) {
		throw new Error("Pictures of the assistant are left");
	}
}

/** Deletes the files a person stored. Stops at the first that stays. */
export async function removeFiles(userId: string): Promise<void> {
	const id = accountId(userId);
	const { env } = await import("@updatenight/env/server");
	await removePictures(id, env);
	await removePostPhotos(id, env);
	await removeChatPictures(id);
}
