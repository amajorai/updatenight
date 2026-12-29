/**
 * What the directory still lacks, as counts: read before and after a
 * backfill to see what it did. Reads only.
 */
import { coversQuery } from "../bulk/covers.ts";
import type { PipelineModels } from "../bulk/deps.ts";
import { pipelineCounts } from "../bulk/job.ts";
import type { EntryModel } from "../component-libraries/sync-rows.ts";
import { TOOLS_WITHOUT_MAKER } from "../makers/backfill.ts";

const PUBLISHED_COMPONENT = { kind: "component", status: "published" };

/** No photo, video, demo or picture of its own: the page draws its name. */
const WITHOUT_PICTURE = {
	componentPreview: null,
	"screenshots.0": { $exists: false },
	$or: [{ ogImage: null }, { ogImage: "" }],
};

export interface DirectoryGaps {
	/** Published components. */
	components: number;
	/** Published components with no preview and no picture. */
	componentsWithoutPicture: number;
	/** Published entries, not components, whose cover is a GitHub card, missing or pending. */
	coversToReplace: number;
	/** Published component libraries with no published component. */
	emptyLibraries: number;
	/** Those that do have draft components, which lack a description and a preview. */
	emptyLibrariesWithDrafts: number;
	/** Published component libraries. */
	libraries: number;
	/** News stories without an outlet. */
	storiesWithoutOutlet: number;
	/** Links stored from Telegram posts, of every channel. */
	telegramLinks: number;
	/** Entries, not components, without a publisher. */
	toolsWithoutMaker: number;
	/** Stored links still waiting for each AI stage. */
	waiting: { extract: number; news: number; triage: number };
}

export interface EmptyLibraries {
	ids: unknown[];
	/** Every published library, empty or not. */
	total: number;
}

/** The published libraries with no published component, synced longest ago first. */
export async function emptyLibraries(
	Entry: EntryModel
): Promise<EmptyLibraries> {
	const [filled, libraries] = await Promise.all([
		Entry.distinct("parentLibraryId", PUBLISHED_COMPONENT) as Promise<
			unknown[]
		>,
		Entry.find({ kind: "component-library", status: "published" })
			.select("_id componentSyncedAt")
			.sort({ componentSyncedAt: 1, _id: 1 })
			.lean() as Promise<{ _id: unknown }[]>,
	]);
	const withComponents = new Set(filled.map(String));
	return {
		ids: libraries
			.map((library) => library._id)
			.filter((id) => !withComponents.has(String(id))),
		total: libraries.length,
	};
}

export async function countDirectoryGaps(
	models: PipelineModels
): Promise<DirectoryGaps> {
	const { Entry, News, RawSource } = models;
	const empty = await emptyLibraries(Entry);
	const [
		withDrafts,
		components,
		componentsWithoutPicture,
		coversToReplace,
		toolsWithoutMaker,
		storiesWithoutOutlet,
		telegramLinks,
		rows,
	] = await Promise.all([
		Entry.distinct("parentLibraryId", {
			kind: "component",
			status: "draft",
			parentLibraryId: { $in: empty.ids },
		}) as Promise<unknown[]>,
		Entry.countDocuments(PUBLISHED_COMPONENT),
		Entry.countDocuments({ ...PUBLISHED_COMPONENT, ...WITHOUT_PICTURE }),
		Entry.countDocuments({
			$and: [
				{ kind: { $ne: "component" }, status: "published" },
				coversQuery({ force: true, onlyGithubCards: true }),
			],
		}),
		Entry.countDocuments(TOOLS_WITHOUT_MAKER),
		News.countDocuments({ brandId: { $exists: false } }),
		RawSource.countDocuments({ kind: "telegram" }),
		pipelineCounts(models),
	]);
	return {
		components,
		componentsWithoutPicture,
		coversToReplace,
		emptyLibraries: empty.ids.length,
		emptyLibrariesWithDrafts: withDrafts.length,
		libraries: empty.total,
		storiesWithoutOutlet,
		telegramLinks,
		toolsWithoutMaker,
		waiting: {
			extract: rows.waitingExtract,
			news: rows.waitingNews,
			triage: rows.waitingTriage,
		},
	};
}
