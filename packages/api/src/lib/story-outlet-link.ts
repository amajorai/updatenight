/**
 * The outlet of a news story that an admin saves by hand. The scraper links
 * its own stories when it writes them; a story from the admin form is linked
 * here, on create and when its source address changes. Nothing here ever
 * fails the save: a story left without an outlet is linked by the next
 * outlet sweep.
 */

interface SavedStory {
	_id: unknown;
	brandId?: unknown;
	sourceName?: unknown;
	sourceUrl?: unknown;
}

/** What a story held before an edit that names a source address. */
export interface StoryBeforeEdit {
	brandId?: unknown;
	sourceUrl?: unknown;
}

function log(line: string): void {
	console.log(`[admin] ${line}`);
}

function failed(story: SavedStory, error: unknown): void {
	const reason = error instanceof Error ? error.message : String(error);
	console.error(`[admin] outlet link of story ${story._id} failed: ${reason}`);
}

/**
 * The id of the outlet's publisher profile, made when it is new. Undefined
 * when the address names no outlet or the lookup failed.
 */
async function findOutlet(story: SavedStory): Promise<string | undefined> {
	if (typeof story.sourceUrl !== "string" || !story.sourceUrl) {
		return;
	}
	const sourceName =
		typeof story.sourceName === "string" ? story.sourceName : "";
	try {
		const { linkStoryOutlet } = await import("@updatenight/scraper");
		return await linkStoryOutlet(story.sourceUrl, sourceName, log);
	} catch (error) {
		failed(story, error);
		return;
	}
}

/** Writes the outlet of a story, or takes it off when there is none. */
async function saveOutlet(story: SavedStory, brandId?: string): Promise<void> {
	try {
		const { News } = await import("@updatenight/db");
		await News.updateOne(
			{ _id: story._id },
			brandId ? { $set: { brandId } } : { $unset: { brandId: 1 } }
		);
	} catch (error) {
		failed(story, error);
	}
}

/**
 * Links a story that was just created. One that was created with an outlet
 * already (the request named it) is left alone.
 */
export async function linkCreatedStory(story: SavedStory): Promise<void> {
	if (story.brandId) {
		return;
	}
	const brandId = await findOutlet(story);
	if (brandId) {
		await saveOutlet(story, brandId);
	}
}

/**
 * What the story holds now, read before an edit so the edit can be compared
 * with it. Undefined, without a read, when the edit names no source address
 * or names the outlet itself: such an edit never changes the link.
 */
export async function storyBeforeEdit(
	id: string,
	edit: unknown
): Promise<StoryBeforeEdit | undefined> {
	if (typeof edit !== "object" || edit === null) {
		return;
	}
	const fields = edit as Record<string, unknown>;
	if (typeof fields.sourceUrl !== "string" || "brandId" in fields) {
		return;
	}
	try {
		const { News } = await import("@updatenight/db");
		const story = (await News.findById(id)
			.select("sourceUrl brandId")
			.lean()) as StoryBeforeEdit | null;
		return story ?? undefined;
	} catch {
		// An id that is none: the update that follows answers for it.
		return;
	}
}

/**
 * Links an edited story again when its source address changed, or when it
 * had no outlet yet. With a new address and no outlet found for it, the old
 * outlet is taken off: it does not publish the new address.
 */
export async function relinkEditedStory(
	story: SavedStory,
	before: StoryBeforeEdit | undefined
): Promise<void> {
	if (!before) {
		return;
	}
	const moved = before.sourceUrl !== story.sourceUrl;
	if (before.brandId && !moved) {
		return;
	}
	const brandId = await findOutlet(story);
	if (brandId || before.brandId) {
		await saveOutlet(story, brandId);
	}
}
