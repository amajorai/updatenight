import { RailNote } from "@/src/components/community/rail-note";
import { JOBS_PATH, postJobTarget } from "@/src/lib/jobs";
import type { JobsViewer } from "./jobs-viewer";
import { OpenToWorkCard } from "./open-to-work-card";

const POST_WORDS = {
	post: {
		link: "Post a job",
		text: "Your team can post now. A job stays listed for 60 days.",
	},
	team: {
		link: "Set up your team",
		text: "Any team with a verified domain can post for free.",
	},
	verify: {
		link: "Verify your domain",
		text: "Prove your team runs its domain first. Then you can post for free.",
	},
} as const;

/** The right column of the job board: matching, and how to post a job. */
export function JobsRail({
	returnTo = JOBS_PATH,
	viewer,
}: {
	/** The page to come back to after signing in. */
	returnTo?: string;
	viewer: JobsViewer | null;
}) {
	const target = postJobTarget(viewer?.teams ?? []);
	const words = POST_WORDS[target.step];
	return (
		<div className="space-y-4">
			{viewer && (
				<OpenToWorkCard
					hasProfile={viewer.matches.hasProfile}
					// A new answer of the server starts the switch again.
					key={String(viewer.matches.openToWork)}
					openToWork={viewer.matches.openToWork}
					returnTo={returnTo}
					signedIn={viewer.signedIn}
				/>
			)}
			<RailNote href={target.href} linkLabel={words.link} title="Hiring?">
				{words.text}
			</RailNote>
		</div>
	);
}
