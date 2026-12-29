"use client";

import type { ShowcaseProject } from "@updatenight/types";
import {
	PopoverDrawer,
	PopoverDrawerContent,
	PopoverDrawerDescription,
	PopoverDrawerHeader,
	PopoverDrawerTitle,
	PopoverDrawerTrigger,
} from "@updatenight/ui/components/popover-drawer";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import { VerifiedBadge } from "@updatenight/ui/components/verified-badge";

/** The badge of a project's page; pressing it says what it means. */
export function ProjectVerified({
	verified,
}: {
	verified: NonNullable<ShowcaseProject["verified"]>;
}) {
	return (
		<PopoverDrawer>
			<PopoverDrawerTrigger
				aria-label={`Verified on ${verified.domain}. What does this mean?`}
				className="inline-flex min-w-0 max-w-full rounded-full outline-none transition-opacity hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring"
				data-testid="project-verified"
			>
				<VerifiedBadge className="h-7 px-3" domain={verified.domain} />
			</PopoverDrawerTrigger>
			<PopoverDrawerContent align="start" className="w-80 p-5">
				<PopoverDrawerHeader>
					<PopoverDrawerTitle className="break-words">
						Verified on {verified.domain}
					</PopoverDrawerTitle>
					<PopoverDrawerDescription className="text-[14px] leading-relaxed">
						The maker, or a team they are in, proved that they run{" "}
						{verified.domain}, where this project's website is. We check again
						every day, and the badge goes when the proof does. It says who runs
						the website, not that we reviewed the project.
					</PopoverDrawerDescription>
				</PopoverDrawerHeader>
				<p className="text-[13.5px] text-foreground/60">
					Verified since <LocalTime format="date" value={verified.since} />
				</p>
			</PopoverDrawerContent>
		</PopoverDrawer>
	);
}
