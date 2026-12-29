"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { PAGE_FRAME, PAGE_TOP } from "@/src/components/page-shell";
import { DIRECTORY_COLUMNS } from "@/src/components/route-loading";
import { ContentSkeleton } from "@/src/components/skeletons/content-skeleton";
import { EntryGridSample } from "@/src/components/skeletons/samples";
import {
	INTRO_GRID,
	IntroText,
	LANDING_SUBTITLE,
	SPOTLIGHT_FRAME,
	SPOTLIGHT_PLACE,
} from "./directory-intro";

/** Any of these in the address opens a list, not the landing view. */
const LIST_PARAMS = ["type", "category", "q", "sort", "page"];
const PICTURES = ["a", "b", "c", "d"];

/**
 * The loading state of the Directory. The landing view opens on words that
 * never change, so they show at once with skeletons for what is still being
 * read; every other view shows `children`.
 */
export function DirectoryLoading({
	children,
	digest,
}: {
	children: ReactNode;
	/** The public newsletter switch, read on the server. */
	digest: boolean;
}) {
	const params = useSearchParams();
	if (LIST_PARAMS.some((name) => params.get(name))) {
		return children;
	}
	return (
		<div className={`${PAGE_FRAME} ${PAGE_TOP} min-h-svh pb-20`}>
			<div className={SPOTLIGHT_PLACE}>
				<div
					className={cn(
						"relative overflow-hidden rounded-3xl bg-frame",
						SPOTLIGHT_FRAME
					)}
				>
					<div className={INTRO_GRID}>
						<IntroText digest={digest} subtitle={LANDING_SUBTITLE}>
							{digest && (
								<div className="mt-7 mb-7 h-12 w-full max-w-md rounded-full bg-background" />
							)}
						</IntroText>
						<ContentSkeleton
							className="self-center"
							label="Loading the directory"
						>
							<div className="grid grid-cols-2 gap-3">
								{PICTURES.map((id) => (
									<div
										className="overflow-hidden rounded-2xl bg-background"
										key={id}
									>
										<div className="aspect-[40/21]" />
										<p className="flex h-9 items-center px-3 text-[13px]">
											Name of a tool
										</p>
									</div>
								))}
							</div>
						</ContentSkeleton>
					</div>
				</div>
				<div className="mt-4 h-9" />
			</div>
			<ContentSkeleton label="Loading the first entries">
				<EntryGridSample className={DIRECTORY_COLUMNS} count={4} />
			</ContentSkeleton>
		</div>
	);
}
