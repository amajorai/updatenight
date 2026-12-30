import type { BuilderProfileRecord } from "@updatenight/db";

/** How many handles of a profile stay links to it, the newest ones. */
const KEPT_HANDLES = 10;

type Handles = Pick<BuilderProfileRecord, "earlierHandles" | "handle">;

/** The earlier handles of a profile that is about to take this handle. */
export function handlesLeftBehind(
	before: Handles | null,
	handle: string
): string[] {
	if (!before) {
		return [];
	}
	const earlier = before.earlierHandles ?? [];
	return [...earlier.filter((old) => old !== before.handle), before.handle]
		.filter((old) => old !== handle)
		.slice(-KEPT_HANDLES);
}

/** Who has a handle now also has its links, whoever had it before. */
export async function takeOverHandle(profile: {
	handle: string;
	userId: string;
}): Promise<void> {
	const { BuilderProfile } = await import("@updatenight/db");
	await BuilderProfile.updateMany(
		{ earlierHandles: profile.handle, userId: { $ne: profile.userId } },
		{ $pull: { earlierHandles: profile.handle } }
	);
}

/**
 * The profile with this handle that the viewer may see: a public one or their
 * own. When nobody has the handle now, the one that had it before.
 */
export async function profileOfHandle(
	handle: string,
	viewerId: string | undefined
): Promise<BuilderProfileRecord | null> {
	const { BuilderProfile } = await import("@updatenight/db");
	const visible = viewerId
		? { $or: [{ isPublic: true }, { userId: viewerId }] }
		: { isPublic: true };
	const find = (by: { earlierHandles: string } | { handle: string }) =>
		BuilderProfile.findOne({
			...by,
			...visible,
		}).lean<BuilderProfileRecord | null>();
	return (await find({ handle })) ?? (await find({ earlierHandles: handle }));
}
