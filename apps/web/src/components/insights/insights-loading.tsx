"use client";

import { PANEL } from "@/src/components/gallery/gallery-classes";
import { PageHeader } from "@/src/components/page-header";
import {
	ContentSkeleton,
	Repeat,
} from "@/src/components/skeletons/content-skeleton";
import { PillsSample } from "@/src/components/skeletons/samples";
import { RANGE_LABEL } from "@/src/lib/insight-text";

const RANGES = Object.values(RANGE_LABEL);
const NUMBERS = ["Views", "Viewers", "Net followers", "Interactions"];
const ROWS = 5;

/** The Insights page while its numbers load, in the same places. */
export function InsightsLoading() {
	return (
		<div className="min-h-svh">
			<PageHeader
				className="mb-6"
				subtitle="How your posts and your profile do."
				title="Insights"
			/>
			<ContentSkeleton label="Loading insights">
				<PillsSample className="flex flex-wrap gap-1.5" labels={RANGES} />
				<p className="mt-6 mb-5 max-w-2xl text-[17px] leading-relaxed">
					How many people saw the posts and the profile in these days, and how
					that compares with the days before.
				</p>
				<div className={PANEL}>
					<div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
						{NUMBERS.map((label) => (
							<div className="p-3 sm:p-4" key={label}>
								<p className="font-medium text-[14px]">{label}</p>
								<p className="mt-3 text-[30px] leading-none">1,234</p>
							</div>
						))}
					</div>
					<div className="mt-6 h-64 rounded-xl bg-background" />
				</div>
			</ContentSkeleton>
		</div>
	);
}

/** The own posts beside the numbers, on their way. */
export function InsightPostsLoading() {
	return (
		<ContentSkeleton label="Loading your posts">
			<div className="space-y-4 px-3 py-2">
				<Repeat count={ROWS}>
					{(index) => (
						<div key={index}>
							<p className="line-clamp-2 text-[14px] leading-snug">
								The first words of a post of yours
							</p>
							<p className="mt-1 text-[12.5px]">12 Dec 2026</p>
						</div>
					)}
				</Repeat>
			</div>
		</ContentSkeleton>
	);
}
