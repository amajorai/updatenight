"use client";

import type { ShowcaseProject } from "@updatenight/types";
import { ProjectCard } from "@/src/components/community/project-card";
import { AddProjectTile } from "./person-actions";
import { ShowMore } from "./show-more";
import { usePersonRows } from "./use-person-rows";

/**
 * A person's projects, newest first, after the tile the owner adds one with.
 * `total` is the count on the tab; Show more brings the rest.
 */
export function PersonProjects({
	handle,
	own,
	projects,
	total,
}: {
	handle: string;
	own: boolean;
	projects: ShowcaseProject[];
	total: number;
}) {
	const { end, rows } = usePersonRows({
		first: projects,
		handle,
		list: "projects",
		total,
	});
	return (
		<>
			<div className="grid grid-cols-1 gap-x-5 gap-y-9 sm:grid-cols-2">
				{own && <AddProjectTile />}
				{rows.map((project) => (
					<ProjectCard headingLevel="h2" key={project.id} project={project} />
				))}
			</div>
			<ShowMore {...end} />
		</>
	);
}
