"use client";

import {
	ContentSkeleton,
	Repeat,
} from "@/src/components/skeletons/content-skeleton";

/** Your stack while it is read from this browser: its items and the panel. */
export function YourStackSkeleton() {
	return (
		<ContentSkeleton label="Loading your stack">
			<div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_260px]">
				<div className="min-w-0">
					<div className="mb-3 flex justify-between gap-3 px-1 text-[13.5px]">
						<p>3 of 3 selected</p>
						<p>Deselect all</p>
					</div>
					<div className="flex flex-col gap-3">
						<Repeat count={3}>
							{(index) => (
								<div className="rounded-2xl bg-frame p-4" key={index}>
									<div className="flex items-start gap-3 pr-8">
										<div className="mt-2.5 size-4 shrink-0 rounded-[5px] bg-background" />
										<div className="size-9 shrink-0 rounded-[22%] bg-background" />
										<div className="min-w-0 flex-1">
											<div className="flex items-center gap-2">
												<p className="font-medium text-[15px]">
													Name of a tool
												</p>
												<div className="h-6 w-14 rounded-full bg-background" />
											</div>
											<p className="mt-1 text-[13px] leading-relaxed">
												What the tool does in one line
											</p>
											<p className="mt-2 text-[12.5px]">Add a note</p>
										</div>
									</div>
								</div>
							)}
						</Repeat>
					</div>
				</div>
				<div className="hidden rounded-2xl bg-frame p-5 lg:block">
					<p className="font-medium text-[15px]">Use it</p>
					<div className="mt-3 flex flex-col gap-2">
						<div className="h-10 rounded-full bg-background" />
						<div className="h-10 rounded-full bg-background" />
					</div>
					<div className="mt-5 border-foreground/10 border-t pt-5">
						<p className="font-medium text-[15px]">Share</p>
						<div className="mt-3 h-10 rounded-full bg-background" />
					</div>
				</div>
			</div>
		</ContentSkeleton>
	);
}
