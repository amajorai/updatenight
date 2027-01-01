"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useTransition } from "react";
import { PullToRefresh } from "./community/feed-live/pull-to-refresh";

/**
 * Pull down at the top of a page the server renders to load it again. What
 * is open or typed on the page stays. Its parent must be `relative`.
 */
export function PullToReload({
	what,
}: {
	/** What loads again, for screen readers: "the news". */
	what: string;
}) {
	const router = useRouter();
	const [loading, startLoading] = useTransition();
	const loaded = useRef<(() => void) | null>(null);

	useEffect(() => {
		if (!loading) {
			loaded.current?.();
			loaded.current = null;
		}
	}, [loading]);

	return (
		<PullToRefresh
			onRefresh={() =>
				new Promise<void>((resolve) => {
					loaded.current = resolve;
					startLoading(() => router.refresh());
				})
			}
			what={what}
		/>
	);
}
