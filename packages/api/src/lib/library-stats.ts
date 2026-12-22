/** How many photos of its components a library card shows. */
const LIBRARY_PREVIEW_SHOTS = 3;

/** A photo of one component's live demo, on the colour around it. */
export interface LibraryPreviewShot {
	background: string;
	name: string;
	url: string;
}

interface LibraryComponentStats {
	_id: unknown;
	count: number;
	shots?: LibraryPreviewShot[];
}

// The libraries of a page, each with the number of its published components
// and up to three photos of their live demos, so a library card shows its
// components instead of the library's share image.
export async function withComponentCounts<T extends { _id: unknown }>(
	libraries: T[]
): Promise<
	Array<T & { componentCount: number; previewShots: LibraryPreviewShot[] }>
> {
	const { Entry } = await import("@updatenight/db");
	const stats = (await Entry.aggregate([
		{
			$match: {
				kind: "component",
				status: "published",
				parentLibraryId: { $in: libraries.map((item) => item._id) },
			},
		},
		// The order of the index made for this read (entry.model.ts): MongoDB
		// answers from the index alone and never sorts or opens an entry.
		{ $sort: { parentLibraryId: 1, featured: -1, name: 1 } },
		{
			$group: {
				_id: "$parentLibraryId",
				count: { $sum: 1 },
				shots: {
					$push: {
						$cond: [
							{
								$and: [
									{ $eq: ["$componentPreview.type", "image"] },
									{ $gt: ["$componentPreview.background", null] },
								],
							},
							{
								background: "$componentPreview.background",
								name: "$name",
								url: "$componentPreview.url",
							},
							null,
						],
					},
				},
			},
		},
		{
			$project: {
				count: 1,
				shots: {
					$slice: [
						{ $filter: { input: "$shots", cond: { $ne: ["$$this", null] } } },
						LIBRARY_PREVIEW_SHOTS,
					],
				},
			},
		},
	])) as LibraryComponentStats[];
	const statsByLibraryId = new Map(
		stats.map((item) => [String(item._id), item])
	);
	return libraries.map((item) => {
		const found = statsByLibraryId.get(String(item._id));
		return {
			...item,
			componentCount: found?.count ?? 0,
			previewShots: found?.shots ?? [],
		};
	});
}

// A mixed list: only its component libraries get counts and photos.
export async function withLibraryStats<
	T extends { _id: unknown; kind?: unknown },
>(items: T[]): Promise<T[]> {
	const libraries = items.filter((item) => item.kind === "component-library");
	if (libraries.length === 0) {
		return items;
	}
	const enriched = await withComponentCounts(libraries);
	const byId = new Map(enriched.map((item) => [String(item._id), item]));
	return items.map((item) => byId.get(String(item._id)) ?? item);
}
