import type { PublicPersonResult } from "@updatenight/types";
import { notFound } from "next/navigation";
import { isNotFoundError } from "@/src/lib/api-error";
import { publicFetch } from "@/src/lib/public-api";
import { renderOg } from "../../og-render";
import { OgProfile } from "../../og-templates-people";

// Native takumi core can only run on the Node.js runtime.
export const runtime = "nodejs";
// A profile can be edited at any time, so its card is always drawn from
// what the API says now, never from a kept answer.
export const revalidate = 0;

const HANDLE = /^[\w.-]{1,64}$/;

async function fetchPerson(handle: string): Promise<PublicPersonResult | null> {
	if (!HANDLE.test(handle)) {
		return null;
	}
	try {
		return await publicFetch<PublicPersonResult>(
			`/api/community/people/${handle}`,
			{ revalidate }
		);
	} catch (error) {
		if (isNotFoundError(error)) {
			return null;
		}
		throw error;
	}
}

/** "3 projects", or nothing when they have none yet. */
function projectCountLine(count: number): string | undefined {
	if (count <= 0) {
		return;
	}
	return `${count} ${count === 1 ? "project" : "projects"}`;
}

/**
 * The share card of a builder: their name, their own line about themselves
 * (else how many projects they show) and the names of those projects.
 */
export async function GET(
	_req: Request,
	{ params }: { params: Promise<{ handle: string }> }
) {
	const { handle } = await params;
	const person = await fetchPerson(handle);
	if (!person) {
		notFound();
	}
	const { profile, projects } = person;
	return renderOg(
		// biome-ignore lint/a11y/useValidAriaRole: `role` is the label on the card, not an ARIA role
		<OgProfile
			entries={projects.map((project) => ({ name: project.title }))}
			line={profile.headline?.trim() || projectCountLine(projects.length)}
			name={profile.displayName}
			role="Maker"
			seed={profile.handle}
		/>
	);
}
