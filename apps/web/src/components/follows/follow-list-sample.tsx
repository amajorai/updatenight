"use client";

import {
	ContentSkeleton,
	Repeat,
} from "@/src/components/skeletons/content-skeleton";

/** The first rows of a list of followers while it is read. */
export function FollowListSample() {
	return (
		<ContentSkeleton label="Loading the list">
			<div className="flex flex-col gap-2">
				<Repeat count={8}>
					{(index) => (
						<div
							className="flex items-center gap-4 rounded-2xl bg-frame px-4 py-3.5"
							key={index}
						>
							<div className="size-11 shrink-0 rounded-[12px] bg-background" />
							<div className="min-w-0 flex-1">
								<p className="truncate font-medium text-[15px]">
									Name of a person
								</p>
								<p className="truncate text-[13.5px]">
									What they do in a few words
								</p>
							</div>
						</div>
					)}
				</Repeat>
			</div>
		</ContentSkeleton>
	);
}
