"use client";

import { SECONDARY_ACTION } from "@/src/components/gallery/gallery-classes";

/** The end of a list on a person's page: a button while more rows are left. */
export function ShowMore({
	loading,
	more,
	onMore,
}: {
	loading: boolean;
	more: boolean;
	onMore: () => void;
}) {
	if (!more) {
		return null;
	}
	return (
		<div className="mt-6 flex justify-center">
			<button
				className={SECONDARY_ACTION}
				disabled={loading}
				onClick={onMore}
				type="button"
			>
				{loading ? "Loading" : "Show more"}
			</button>
		</div>
	);
}
