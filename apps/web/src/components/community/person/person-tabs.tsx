"use client";

import { type ReactNode, useLayoutEffect, useRef } from "react";
import { pillClass } from "@/src/components/gallery/gallery-classes";
import { TabSlide } from "@/src/components/motion/tab-slide";
import { PERSON_TABS, type PersonTab } from "@/src/lib/person-page";
import { quiet } from "@/src/lib/tab-slide/copy";
import { usePersonState } from "./use-person-state";

const LABELS: Record<PersonTab, string> = {
	articles: "Articles",
	posts: "Posts",
	projects: "Projects",
	replies: "Replies",
	todos: "Todos",
};

/** A still picture of a tab that is on the page, only not shown. */
function PanelCopy({ id }: { id: string }) {
	const box = useRef<HTMLDivElement>(null);
	useLayoutEffect(() => {
		const copy = document.getElementById(id)?.cloneNode(true);
		if (copy instanceof HTMLElement) {
			copy.hidden = false;
			quiet(copy);
			box.current?.replaceChildren(copy);
		}
	}, [id]);
	return <div ref={box} />;
}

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
				className="-mx-4 -my-1 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] sm:m-0 sm:flex-wrap sm:overflow-visible sm:p-0"
				data-tab-row=""
				role="tablist"
			>
				{PERSON_TABS.map((name) => (
					<button
						aria-controls={`person-panel-${name}`}
						aria-selected={tab === name}
						className={pillClass(tab === name)}
						data-tab={name}
						id={`person-tab-${name}`}
						key={name}
						onClick={() => setTab(name)}
						role="tab"
						type="button"
					>
						{LABELS[name]}
						<span className="tabular-nums opacity-65">{counts[name]}</span>
					</button>
				))}
			</div>
			<TabSlide
				className="mt-6"
				name="person"
				peek={(name) => <PanelCopy id={`person-panel-${name}`} />}
				value={tab}
			>
				{PERSON_TABS.map((name) => (
					<div
						aria-labelledby={`person-tab-${name}`}
						hidden={tab !== name}
						id={`person-panel-${name}`}
						key={name}
						role="tabpanel"
					>
						{panels[name]}
					</div>
				))}
			</TabSlide>
		</div>
	);
}
