/** The kinds of role a job is filed under, for the role filter. */
export const JOB_ROLES = [
	"engineering",
	"design",
	"product",
	"data",
	"devrel",
	"marketing",
	"sales",
	"operations",
	"other",
] as const;
/** Where the work happens. */
export const JOB_REMOTE = ["remote", "hybrid", "onsite"] as const;
export const JOB_TYPES = [
	"full-time",
	"part-time",
	"contract",
	"internship",
] as const;

export type JobRole = (typeof JOB_ROLES)[number];
export type JobRemote = (typeof JOB_REMOTE)[number];
export type JobType = (typeof JOB_TYPES)[number];

export const JOB_ROLE_LABELS: Record<JobRole, string> = {
	engineering: "Engineering",
	design: "Design",
	product: "Product",
	data: "Data and AI",
	devrel: "Developer relations",
	marketing: "Marketing",
	sales: "Sales",
	operations: "Operations",
	other: "Other",
};

export const JOB_REMOTE_LABELS: Record<JobRemote, string> = {
	remote: "Remote",
	hybrid: "Hybrid",
	onsite: "On site",
};

export const JOB_TYPE_LABELS: Record<JobType, string> = {
	"full-time": "Full time",
	"part-time": "Part time",
	contract: "Contract",
	internship: "Internship",
};

/** How many days a job stays listed before it needs posting again. */
export const JOB_LISTED_DAYS = 60;
/** Open jobs one team may have at once. */
export const MAX_OPEN_JOBS = 50;
/** Tools and languages one job may name. */
export const MAX_JOB_TOOLS = 12;

/** A job as the public list and job page show it. */
export interface PublicJob {
	applyEmail?: string;
	applyUrl?: string;
	company: {
		/** The verified domain of the team. */
		domain: string;
		logo?: string;
		name: string;
		/** The team's publisher page, when it runs one. */
		slug?: string;
	};
	createdAt: string;
	description: string;
	expiresAt: string;
	id: string;
	location: string;
	open: boolean;
	/**
	 * Whoever posted it is still in the team and has a confirmed email address
	 * on a domain the team has verified. The address itself never leaves the
	 * API.
	 */
	posterVerified: boolean;
	remote: JobRemote;
	role: JobRole;
	salary: string;
	slug: string;
	stack: string[];
	title: string;
	type: JobType;
}

/** Why a job matched a person, one line each. */
export interface JobMatchReason {
	kind: "skill" | "stack" | "project" | "location" | "remote";
	text: string;
}

export interface JobMatch {
	job: PublicJob;
	reasons: JobMatchReason[];
	/** 0 to 100. */
	score: number;
}
