"use client";

import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import {
	ContentSkeleton,
	Repeat,
} from "@/src/components/skeletons/content-skeleton";

/**
 * Deals while it loads, as in route-loading.tsx: the heading and the list of
 * the coming sales, which is what the page shows most of the year.
 */
export function DealsLoading() {
	return (
		<PageShell className="min-h-svh">
			<PageHeader face="sans" title="Deals" />
			<ContentSkeleton label="Loading the deals">
				<p className="mt-3 max-w-xl text-[15px] leading-relaxed">
					One or two plain sentences about the sale that is running now, or
					about the next ones and their dates.
				</p>
				<p className="mt-8 font-semibold text-[20px] tracking-tight">
					Coming sales
				</p>
				<div className="mt-4">
					<Repeat count={2}>
						{(index) => (
							<div
								className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between sm:gap-6 sm:p-5"
								key={index}
							>
								<div className="min-w-0">
									<p className="font-medium text-[16px]">Name of the sale</p>
									<p className="mt-1 text-[14px]">
										26 May 2027 to 30 May 2027, Worldwide
									</p>
									<p className="mt-1 max-w-xl text-[14px]">
										One plain sentence that says what is on sale, in which
										countries it works and on which days of the month it runs.
									</p>
								</div>
								<p className="shrink-0 text-[14px]">
									Submissions open 27 Oct 2027
								</p>
							</div>
						)}
					</Repeat>
				</div>
			</ContentSkeleton>
		</PageShell>
	);
}
