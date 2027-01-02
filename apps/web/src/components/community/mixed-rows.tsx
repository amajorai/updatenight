"use client";

import { FeedGroupRow } from "./feed-group-row";
import { ReadingRow } from "./feed-reading/reading-row";
import { type MixedItem, mixedKey } from "./mixed-items";
import { MixedRow } from "./mixed-row";

/** The rows of Trending and Following, each as its own kind of card. */
export function MixedRows({
	authenticated,
	items,
}: {
	authenticated: boolean;
	items: MixedItem[];
}) {
	return (
		<div className="un-arrive space-y-1">
			{items.map((item) => (
				<ReadingRow key={mixedKey(item)} rowKey={mixedKey(item)}>
					{item.kind === "group" ? (
						<FeedGroupRow authenticated={authenticated} group={item} />
					) : (
						<MixedRow authenticated={authenticated} item={item} />
					)}
				</ReadingRow>
			))}
		</div>
	);
}
