"use client";

import type { ReactNode } from "react";
import { TabSlide } from "@/src/components/motion/tab-slide";
import { FeedSkeleton } from "./feed-skeleton";

/**
 * What the chosen tab of the feed shows. On a phone the rows reach a little
 * into the page margin, so the words keep their width beside the pictures.
 */
export function FeedSlide({
	children,
	sort,
}: {
	children: ReactNode;
	sort: string;
}) {
	return (
		<TabSlide
			className="-mx-2 mt-5 sm:mx-0"
			name="feed"
			peek={<FeedSkeleton label="Loading the feed" rows={6} />}
			value={sort}
		>
			{children}
		</TabSlide>
	);
}
