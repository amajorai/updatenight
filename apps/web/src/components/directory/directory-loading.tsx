"use client";

import { Skeleton } from "@updatenight/ui/components/skeleton";
import { cn } from "@updatenight/ui/lib/utils";
import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { PAGE_FRAME, PAGE_TOP } from "@/src/components/page-shell";
import { CardSkeleton } from "@/src/components/route-loading";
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
 * never change, so they show at once with grey tiles for what is still being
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
			<span className="sr-only" role="status">
				Loading
			</span>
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
						<div className="grid grid-cols-2 gap-3 self-center">
							{PICTURES.map((id) => (
								<div
									className="overflow-hidden rounded-2xl bg-background"
									key={id}
								>
									<div className="aspect-[40/21]" />
									<div className="h-9" />
								</div>
							))}
						</div>
					</div>
				</div>
				<Skeleton className="mx-auto mt-4 h-9 w-40 rounded-full" />
			</div>
			<div className="grid grid-cols-1 gap-x-5 gap-y-9 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
				{PICTURES.map((id) => (
					<CardSkeleton key={id} />
				))}
			</div>
		</div>
	);
}
