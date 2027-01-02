import type { ShowcaseProject } from "@updatenight/types";
import { notFound } from "next/navigation";
import { isNotFoundError } from "@/src/lib/api-error";
import { publicFetch } from "@/src/lib/public-api";
import { renderOg } from "../../og-render";
import { OgEntry } from "../../og-templates";

// Native takumi core can only run on the Node.js runtime.
export const runtime = "nodejs";
// A project can be edited at any time, so its card is always drawn from
// what the API says now, never from a kept answer.
export const revalidate = 0;

const PROJECT_ID = /^[\w-]{1,64}$/;

async function fetchProject(id: string): Promise<ShowcaseProject | null> {
	if (!PROJECT_ID.test(id)) {
		return null;
	}
	try {
		return await publicFetch<ShowcaseProject>(`/api/community/projects/${id}`, {
			revalidate,
		});
	} catch (error) {
		if (isNotFoundError(error)) {
			return null;
		}
		throw error;
	}
}

/** The share card of a project: its title, tagline, category and who built it. */
export async function GET(
	_req: Request,
	{ params }: { params: Promise<{ id: string }> }
) {
	const { id } = await params;
	const project = await fetchProject(id);
	if (!project) {
		notFound();
	}
	return renderOg(
		<OgEntry
			facts={project.category ? [project.category] : []}
			kind="project"
			maker={project.owner.name}
			name={project.title}
			seed={id}
			tagline={project.tagline}
		/>
	);
}
