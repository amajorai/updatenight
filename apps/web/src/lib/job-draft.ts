import {
	type JobRemote,
	type JobRole,
	type JobType,
	MAX_JOB_TOOLS,
	type PublicJob,
} from "@updatenight/types/jobs";

/**
 * The words of the job form while a team types them, and the first thing
 * that keeps them from being posted. The API checks the same again
 * (packages/api/src/lib/jobs.ts); this only says it before the call.
 */

export interface JobDraft {
	applyEmail: string;
	applyUrl: string;
	description: string;
	location: string;
	/** Empty until the team picks one. */
	remote: JobRemote | "";
	/** Empty until the team picks one. */
	role: JobRole | "";
	salary: string;
	/** Tools and languages, with commas between them. */
	stack: string;
	title: string;
	type: JobType;
}

/** How long each text may be, as the API takes it. */
export const JOB_DRAFT_MAX = {
	applyEmail: 200,
	applyUrl: 500,
	description: 8000,
	location: 80,
	salary: 80,
	stack: 600,
	title: 100,
} as const;

export const JOB_TITLE_MIN = 3;
export const JOB_DESCRIPTION_MIN = 80;

export const EMPTY_JOB_DRAFT: JobDraft = {
	applyEmail: "",
	applyUrl: "",
	description: "",
	location: "",
	remote: "",
	role: "",
	salary: "",
	stack: "",
	title: "",
	type: "full-time",
};

/** A posted job as the form shows it, to edit. */
export function draftOf(job: PublicJob): JobDraft {
	return {
		applyEmail: job.applyEmail ?? "",
		applyUrl: job.applyUrl ?? "",
		description: job.description,
		location: job.location,
		remote: job.remote,
		role: job.role,
		salary: job.salary,
		stack: job.stack.join(", "),
		title: job.title,
		type: job.type,
	};
}

export interface DraftProblem {
	field: keyof JobDraft;
	message: string;
}

const WEB_ADDRESS = /^https?:\/\/[^\s/]+/i;
const EMAIL = /^[^\s@<>()"',;:]+@[^\s@<>()"',;:]+\.[a-z]{2,}$/i;

/** How many different tools the list names, ignoring empty places. */
function toolCount(stack: string): number {
	const names = stack.split(",").map((name) => name.trim().toLowerCase());
	return new Set(names.filter(Boolean)).size;
}

/** The first thing to fix before the job can be posted, or null. */
export function draftProblem(draft: JobDraft): DraftProblem | null {
	const applyUrl = draft.applyUrl.trim();
	const applyEmail = draft.applyEmail.trim();
	const checks: [boolean, DraftProblem][] = [
		[
			draft.title.trim().length < JOB_TITLE_MIN,
			{ field: "title", message: "Add a job title." },
		],
		[draft.role === "", { field: "role", message: "Pick a role." }],
		[
			draft.remote === "",
			{ field: "remote", message: "Pick remote, hybrid or on site." },
		],
		[
			toolCount(draft.stack) > MAX_JOB_TOOLS,
			{ field: "stack", message: `Name at most ${MAX_JOB_TOOLS} tools.` },
		],
		[
			draft.description.trim().length < JOB_DESCRIPTION_MIN,
			{
				field: "description",
				message: `Describe the job in at least ${JOB_DESCRIPTION_MIN} characters.`,
			},
		],
		[
			applyUrl !== "" && !WEB_ADDRESS.test(applyUrl),
			{ field: "applyUrl", message: "Use a full https:// link." },
		],
		[
			applyEmail !== "" && !EMAIL.test(applyEmail),
			{ field: "applyEmail", message: "Use a valid email." },
		],
		[
			applyUrl === "" && applyEmail === "",
			{ field: "applyUrl", message: "Add a link or an email to apply." },
		],
	];
	return checks.find(([wrong]) => wrong)?.[1] ?? null;
}

/** Whether a field name of the API is one of the form's. */
export function isDraftField(name: string | null): name is keyof JobDraft {
	return name !== null && name in EMPTY_JOB_DRAFT;
}
