import { randomBytes } from "node:crypto";
import {
	JOB_LISTED_DAYS,
	JOB_REMOTE,
	JOB_ROLES,
	JOB_TYPES,
	type PublicJob,
} from "@updatenight/types/jobs";
import { z } from "zod";

/**
 * Jobs that teams with a verified domain post: what a post may hold, how a
 * tool or language is compared, and the public shape of a job.
 */

const MAX_STACK = 12;
const SLUG_UNSAFE = /[^a-z0-9]+/g;
const SLUG_EDGES = /^-+|-+$/g;
const STACK_SPACES = /[\s._-]+/g;
const DOT_JS = /\.js$/;
const SAFE_EMAIL = /^[^\s@<>()"',;:]+@[^\s@<>()"',;:]+\.[a-z]{2,}$/i;

/** Other spellings of the same tool or language, by their compared key. */
const STACK_ALIASES: Record<string, string> = {
	js: "javascript",
	ts: "typescript",
	node: "nodejs",
	golang: "go",
	postgres: "postgresql",
	psql: "postgresql",
	k8s: "kubernetes",
	reactjs: "react",
	vuejs: "vue",
	py: "python",
	"c#": "csharp",
	tailwindcss: "tailwind",
	next: "nextjs",
	gcp: "googlecloud",
	llm: "llms",
};

/**
 * The key two names of a tool or language are compared by: lower case,
 * without spaces, dots and dashes, with common short names spelled out.
 * "Node.js", "node" and "NodeJS" all read "nodejs".
 */
export function stackKey(term: string): string {
	const flat = term
		.trim()
		.toLowerCase()
		.replace(DOT_JS, "js")
		.replace(STACK_SPACES, "");
	return STACK_ALIASES[flat] ?? flat;
}

/** The tools of a post, trimmed, without repeats (by key), at most 12. */
export function cleanStack(terms: readonly string[]): string[] {
	const seen = new Set<string>();
	const out: string[] = [];
	for (const raw of terms) {
		const term = raw.trim().slice(0, 30);
		const key = stackKey(term);
		if (!key || seen.has(key)) {
			continue;
		}
		seen.add(key);
		out.push(term);
		if (out.length >= MAX_STACK) {
			break;
		}
	}
	return out;
}

/** A web address to apply at: http(s) only. */
function isWebAddress(value: string): boolean {
	try {
		const url = new URL(value);
		return url.protocol === "https:" || url.protocol === "http:";
	} catch {
		return false;
	}
}

const stackInput = z
	.union([z.array(z.string().max(60)).max(40), z.string().max(600)])
	.transform((value) =>
		cleanStack(typeof value === "string" ? value.split(",") : value)
	);

const applyUrlField = z
	.string()
	.trim()
	.max(500)
	.refine((v) => v === "" || isWebAddress(v), "Use a full https:// link.");
const applyEmailField = z
	.string()
	.trim()
	.max(200)
	.refine((v) => v === "" || SAFE_EMAIL.test(v), "Use a valid email.");

const jobFields = {
	title: z
		.string()
		.trim()
		.min(3, "Add a job title.")
		.max(100, "Keep the title under 100 characters."),
	role: z.enum(JOB_ROLES, { error: "Pick a role." }),
	remote: z.enum(JOB_REMOTE, { error: "Pick remote, hybrid or on site." }),
	type: z.enum(JOB_TYPES).default("full-time"),
	location: z.string().trim().max(80).default(""),
	stack: stackInput.default([]),
	description: z
		.string()
		.trim()
		.min(80, "Describe the job in at least 80 characters.")
		.max(8000, "Keep the description under 8,000 characters."),
	salary: z.string().trim().max(80).default(""),
	applyUrl: applyUrlField.default(""),
	applyEmail: applyEmailField.default(""),
};

const needsApply = (job: { applyUrl: string; applyEmail: string }) =>
	job.applyUrl !== "" || job.applyEmail !== "";
const APPLY_MESSAGE = {
	message: "Add a link or an email to apply.",
	path: ["applyUrl"],
};

/** A new job as a team posts it. */
export const jobInputSchema = z
	.object(jobFields)
	.refine(needsApply, APPLY_MESSAGE);

/** A change to a job: any of its fields, or open/closed. */
export const jobPatchSchema = z
	.object({
		title: jobFields.title.optional(),
		role: jobFields.role.optional(),
		remote: jobFields.remote.optional(),
		type: z.enum(JOB_TYPES).optional(),
		location: z.string().trim().max(80).optional(),
		stack: stackInput.optional(),
		description: jobFields.description.optional(),
		salary: z.string().trim().max(80).optional(),
		applyUrl: applyUrlField.optional(),
		applyEmail: applyEmailField.optional(),
		status: z.enum(["open", "closed"]).optional(),
	})
	.strict();

export type JobPatch = z.infer<typeof jobPatchSchema>;

export type JobInput = z.infer<typeof jobInputSchema>;

/** The words of the title and a short random id: "senior-engineer-3f9a1c". */
export function jobSlug(title: string): string {
	const words = title
		.toLowerCase()
		.replace(SLUG_UNSAFE, "-")
		.replace(SLUG_EDGES, "")
		.slice(0, 60)
		.replace(SLUG_EDGES, "");
	const id = randomBytes(3).toString("hex");
	return words ? `${words}-${id}` : `job-${id}`;
}

/** When a job posted or reopened `now` leaves the list. */
export function listedUntil(now: Date): Date {
	return new Date(now.getTime() + JOB_LISTED_DAYS * 24 * 60 * 60 * 1000);
}

export interface JobRow {
	_id: unknown;
	applyEmail?: string | null;
	applyUrl?: string | null;
	brandSlug?: string | null;
	companyDomain: string;
	companyLogo?: string | null;
	companyName: string;
	createdAt?: Date | string;
	/** Who posted it; never leaves the API. */
	createdBy?: string | null;
	description: string;
	expiresAt: Date | string;
	location?: string | null;
	orgId: string;
	remote: string;
	role: string;
	salary?: string | null;
	slug: string;
	stack?: string[] | null;
	status: string;
	title: string;
	type?: string | null;
}

const iso = (value: Date | string | undefined) =>
	value ? new Date(value).toISOString() : new Date(0).toISOString();

/** Whether a job is open and not past its date. */
export function isJobOpen(row: JobRow, now: Date = new Date()): boolean {
	return (
		row.status === "open" && new Date(row.expiresAt).getTime() > now.getTime()
	);
}

/**
 * A job as anyone may see it. `posterVerified` comes from job-posters.ts;
 * without it nobody is said to be verified.
 */
export function publicJob(
	row: JobRow,
	now: Date = new Date(),
	posterVerified = false
): PublicJob {
	return {
		id: String(row._id),
		slug: row.slug,
		title: row.title,
		role: row.role as PublicJob["role"],
		remote: row.remote as PublicJob["remote"],
		type: (row.type ?? "full-time") as PublicJob["type"],
		location: row.location ?? "",
		stack: row.stack ?? [],
		description: row.description,
		salary: row.salary ?? "",
		...(row.applyUrl ? { applyUrl: row.applyUrl } : {}),
		...(row.applyEmail ? { applyEmail: row.applyEmail } : {}),
		company: {
			name: row.companyName,
			domain: row.companyDomain,
			...(row.companyLogo ? { logo: row.companyLogo } : {}),
			...(row.brandSlug ? { slug: row.brandSlug } : {}),
		},
		createdAt: iso(row.createdAt),
		expiresAt: iso(row.expiresAt),
		open: isJobOpen(row, now),
		posterVerified,
	};
}

/** The first problem of a job form, with the field it belongs to. */
export function jobFormIssue(error: {
	issues: { message: string; path: PropertyKey[] }[];
}): { error: string; field?: string } {
	const issue = error.issues[0];
	if (!issue) {
		return { error: "Check the job details." };
	}
	const field = issue.path.map(String).join(".");
	return field ? { error: issue.message, field } : { error: issue.message };
}
