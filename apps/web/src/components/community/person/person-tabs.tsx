"use client";

import type { ReactNode } from "react";
import { pillClass } from "@/src/components/gallery/gallery-classes";
import { PERSON_TABS, type PersonTab } from "@/src/lib/person-page";
import { usePersonState } from "./use-person-state";

const LABELS: Record<PersonTab, string> = {
	articles: "Articles",
	posts: "Posts",
	projects: "Projects",
	replies: "Replies",
	todos: "Todos",
};

/**
 * The pill tabs of a person's page with how many each holds. The tab lives
 * in the address (`?tab=`), so a reload and Back and Forward keep it.
 */
export function PersonTabs({
	counts,
	panels,
}: {
	counts: Record<PersonTab, number>;
	panels: Record<PersonTab, ReactNode>;
}) {
	const { setTab, tab } = usePersonState();
	return (
		<div className="mt-10" data-swipe-tabs="">
			<div
				aria-label="What they share"
				className="flex flex-wrap gap-2"
				role="tablist"
			>
				{PERSON_TABS.map((name) => (
					<button
						aria-controls={`person-panel-${name}`}
						aria-selected={tab === name}
						className={pillClass(tab === name)}
						id={`person-tab-${name}`}
						key={name}
						onClick={() => setTab(name)}
						role="tab"
						type="button"
					>
						{LABELS[name]}
						<span
							className={
								tab === name
									? "text-background/60 tabular-nums"
									: "text-foreground/60 tabular-nums"
							}
						>
							{counts[name]}
						</span>
					</button>
				))}
			</div>
			{PERSON_TABS.map((name) => (
				<div
					aria-labelledby={`person-tab-${name}`}
					className="mt-6"
					hidden={tab !== name}
					id={`person-panel-${name}`}
					key={name}
					role="tabpanel"
				>
					{panels[name]}
				</div>
			))}
		</div>
	);
}
