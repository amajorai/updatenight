"use client";

import { PANEL } from "@/src/components/gallery/gallery-classes";
import { PageShell } from "@/src/components/page-shell";
import {
	ContentSkeleton,
	Repeat,
} from "@/src/components/skeletons/content-skeleton";
import { PillsSample } from "@/src/components/skeletons/samples";

const CARDS = 4;

function SecurityCardSample() {
	return (
		<div className={`${PANEL} space-y-3`}>
			<div className="flex items-center gap-1.5">
				<div className="h-7 rounded-full bg-background px-3 text-[12.5px]">
					Critical 9.8
				</div>
				<p className="text-[12.5px]">CVE-0000-00000</p>
			</div>
			<div>
				<p className="font-medium text-[16px] leading-6">
					What goes wrong in which package, in one line
				</p>
				<p className="mt-1.5 text-[13.5px] leading-5">
					What someone could do with it and when it matters, in a sentence or
					two that run on over some lines of the card.
				</p>
			</div>
			<p className="text-[13.5px] leading-5">
				a-package (npm) before 1.2.3, fixed in 1.2.3
			</p>
		</div>
	);
}

/** The page on its way: the heading, the filters and the first cards. */
export function SecurityLoading() {
	return (
		<PageShell width="narrow">
			<ContentSkeleton
				className="min-h-svh"
				label="Loading the security incidents"
			>
				<p className="font-display text-[40px] leading-none sm:text-[52px]">
					Security incidents
				</p>
				<div className="mt-8 h-11 rounded-full bg-frame" />
				<PillsSample
					className="mt-3 flex flex-wrap gap-1.5"
					labels={["Any severity", "Any ecosystem", "In our directory"]}
				/>
				<p className="mt-10 font-medium text-[15px]">Newest first</p>
				<div className="mt-4 space-y-3">
					<Repeat count={CARDS}>
						{(index) => <SecurityCardSample key={index} />}
					</Repeat>
				</div>
			</ContentSkeleton>
		</PageShell>
	);
}
