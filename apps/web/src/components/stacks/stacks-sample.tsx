"use client";

import { SECTION_TITLE } from "@/src/components/gallery/gallery-classes";
import {
	ContentSkeleton,
	Repeat,
} from "@/src/components/skeletons/content-skeleton";

/** All stacks while they are read: the cards of the known builders. */
export function StacksSample() {
	return (
		<ContentSkeleton label="Loading the stacks">
			<p className={SECTION_TITLE}>Known builders</p>
			<p className="mt-1 text-[13px]">
				Gathered from their own videos, posts, talks and setup pages.
			</p>
			<div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
				<Repeat count={6}>
					{(card) => (
						<div
							className="flex min-w-0 flex-col rounded-2xl bg-frame p-4 sm:p-5"
							key={card}
						>
							<div className="flex gap-1.5">
								<Repeat count={5}>
									{(logo) => (
										<div
											className="size-9 shrink-0 rounded-[22%] bg-background"
											key={logo}
										/>
									)}
								</Repeat>
							</div>
							<p className="mt-4 truncate font-medium text-[15.5px] leading-snug">
								Name of the whole stack
							</p>
							<p className="mt-1 text-[13px]">Name of the person</p>
							<p className="mt-2 line-clamp-2 text-[13.5px] leading-relaxed">
								The first words about the stack, enough to say what the person
								builds with it from day to day.
							</p>
							<p className="pt-3 text-[12.5px]">12 items, updated 3 May</p>
						</div>
					)}
				</Repeat>
			</div>
		</ContentSkeleton>
	);
}
