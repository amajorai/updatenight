"use client";

import { FeedGroupRow } from "./feed-group-row";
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
			{items.map((item) =>
				item.kind === "group" ? (
					<FeedGroupRow
						authenticated={authenticated}
						group={item}
						key={mixedKey(item)}
					/>
				) : (
					<MixedRow
						authenticated={authenticated}
						item={item}
						key={mixedKey(item)}
					/>
				)
			)}
		</div>
	);
}
