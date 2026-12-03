import { COMPONENT_SHARE_CARD_URL } from "@updatenight/types/component-library";
import type { PipelineStage } from "mongoose";

/** Preview kinds that show the component itself. */
const PICTURE_PREVIEWS = ["image", "video", "demo"];

/** The id hash as a number between -0.5 and 0.5. */
const HASH_RANGE = 2 ** 64;

/** Added to the turn key of a component without a picture. */
const AFTER_PICTURED = 2;

/** 1 for a component with a picture of its own, 0 for a name-only one. */
const PICTURED = {
	$cond: [
		{
			$and: [
				{ $in: ["$componentPreview.type", PICTURE_PREVIEWS] },
				{
					$not: {
						$regexMatch: {
							input: { $ifNull: ["$componentPreview.url", ""] },
							regex: COMPONENT_SHARE_CARD_URL.source,
							options: COMPONENT_SHARE_CARD_URL.flags,
						},
					},
				},
			],
		},
		1,
		0,
	],
};

/**
 * The ids of one page of the mixed components list, in order.
 *
 * Components are loaded one library at a time, so newest first shows
 * hundreds from one library in a row. The mix takes turns instead: one
 * component of every library, then a second of each, and so on, with every
 * pictured component ahead of the name-only ones. Inside a turn the order
 * is a hash of the id: it looks shuffled, but it is the same on every
 * request, so pages never overlap.
 */
export function componentMixPipeline(
	filter: Record<string, unknown>,
	page: { limit: number; skip: number }
): PipelineStage[] {
	return [
		{ $match: filter },
		{
			$project: {
				hash: {
					$divide: [{ $toDouble: { $toHashedIndexKey: "$_id" } }, HASH_RANGE],
				},
				library: "$parentLibraryId",
				pictured: PICTURED,
			},
		},
		{
			// Pictured components take the first turns of their library.
			$set: {
				turnKey: {
					$add: [
						"$hash",
						{ $multiply: [{ $subtract: [1, "$pictured"] }, AFTER_PICTURED] },
					],
				},
			},
		},
		{
			$setWindowFields: {
				partitionBy: "$library",
				sortBy: { turnKey: 1 },
				output: { turn: { $documentNumber: {} } },
			},
		},
		{ $sort: { pictured: -1, turn: 1, hash: 1, _id: 1 } },
		{ $skip: page.skip },
		{ $limit: page.limit },
		{ $project: { _id: 1 } },
	];
}
