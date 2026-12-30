"use client";

import { Card, CardContent } from "@updatenight/ui/components/card";
import { PageShell } from "@/src/components/page-shell";
import { ContentSkeleton } from "@/src/components/skeletons/content-skeleton";

/** Publisher settings on their way: the heading, the tabs and two cards. */
export function OrgSettingsSkeleton() {
	return (
		<PageShell className="space-y-4" width="narrow">
			<ContentSkeleton label="Loading the publisher settings">
				<div className="mb-8 flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
					<div className="flex min-w-0 items-center gap-4">
						<div className="size-16 shrink-0 rounded-xl bg-frame" />
						<div className="min-w-0">
							<p className="font-display text-[36px] leading-[0.95] sm:text-[44px]">
								Publisher
							</p>
							<p className="mt-2 text-[14px]">
								@publisher · Publisher settings
							</p>
						</div>
					</div>
					<div className="h-10 w-40 rounded-full bg-frame" />
				</div>
				<div className="flex h-9 items-center font-medium text-[13px] sm:gap-1 sm:px-1 sm:text-sm">
					<p className="px-1.5 py-1 sm:px-3">General</p>
					<p className="px-1.5 py-1 sm:px-3">Members</p>
					<p className="px-1.5 py-1 sm:px-3">Invitations</p>
					<p className="px-1.5 py-1 sm:px-3">Domains</p>
					<p className="px-1.5 py-1 sm:px-3">Jobs</p>
				</div>
			</ContentSkeleton>
			<Card className="bg-frame" size="sm">
				<CardContent>
					<ContentSkeleton label="Loading the logo">
						<p className="mb-4 font-medium text-base">Logo</p>
						<div className="flex items-center gap-4">
							<div className="size-14 shrink-0 rounded-xl bg-background" />
							<div>
								<p className="font-medium text-sm">Publisher</p>
								<p className="text-xs">/publisher</p>
							</div>
						</div>
					</ContentSkeleton>
				</CardContent>
			</Card>
			<Card className="bg-frame" size="sm">
				<CardContent>
					<ContentSkeleton label="Loading the name">
						<p className="mb-4 font-medium text-base">Publisher name</p>
						<div className="flex items-center gap-2">
							<div className="h-9 flex-1 rounded-3xl bg-background" />
							<div className="h-8 w-16 rounded-full bg-background" />
						</div>
					</ContentSkeleton>
				</CardContent>
			</Card>
		</PageShell>
	);
}
