import type { JobMatch } from "@updatenight/types/jobs";
import type { Document, Filter } from "mongodb";
import { connectedDb } from "./connected-db.ts";
import { type MatchCandidate, matchJob } from "./job-match.ts";
import { verifiedPosterJobs } from "./job-posters.ts";
import { type JobRow, publicJob } from "./jobs.ts";
import { storedIds } from "./stored-ids.ts";

/**
 * Jobs against the database: which jobs list (open, in date, from a team
 * that still has a verified domain), who may post, the team as a job shows
 * it, and the matches of a person who is open to work.
 */

/** The filter of the teams with these ids, whichever shape they are in. */
function teamsById(ids: readonly string[]): Filter<Document> {
	// `_id` may hold the string or the ObjectId, wider than the driver's type.
	const byStoredId: Document = { _id: { $in: storedIds(ids) } };
	return { $or: [{ id: { $in: [...ids] } }, byStoredId] };
}

/** A team's id as the app passes it around. */
function teamIdOf(team: { _id?: unknown; id?: unknown }): string {
	return String(team.id ?? team._id);
}

/**
 * The teams with a verified domain now. A deleted team's domain record can
 * outlive it, so only teams that still exist count.
 */
export async function verifiedOrgIds(): Promise<string[]> {
	const { DomainVerification, client } = await connectedDb();
	const ids = (await DomainVerification.distinct("orgId", {
		status: "verified",
	})) as string[];
	if (ids.length === 0) {
		return [];
	}
	const teams = await client
		.db()
		.collection("organization")
		.find<{ _id?: unknown; id?: string }>(teamsById(ids), {
			projection: { id: 1 },
		})
		.toArray();
	return teams.map(teamIdOf);
}

/** The filter of the jobs that list now, with `extra` on top. */
export async function listedFilter(
	extra: Record<string, unknown> = {},
	now: Date = new Date()
): Promise<Record<string, unknown>> {
	return {
		...extra,
		status: "open",
		expiresAt: { $gt: now },
		orgId: { $in: await verifiedOrgIds() },
	};
}

const COUNT_KEEP_MS = 60_000;
let counted: { at: number; count: number } | null = null;

/** How many jobs list now; kept a minute, as every page's nav asks. */
export async function listedJobCount(): Promise<number> {
	if (counted && Date.now() - counted.at < COUNT_KEEP_MS) {
		return counted.count;
	}
	const { Job } = await connectedDb();
	const count = await Job.countDocuments(await listedFilter());
	counted = { at: Date.now(), count };
	return count;
}

/** Forgets the kept count, after a post, a close or a delete. */
export function forgetJobCount(): void {
	counted = null;
}

export interface TeamIdentity {
	brandSlug?: string;
	companyDomain: string;
	companyLogo?: string;
	companyName: string;
}

/**
 * The team as its jobs show it: its publisher page's name and logo when it
 * runs one, else its own, and its first verified domain. Null when the team
 * has no verified domain.
 */
export async function teamIdentity(
	orgId: string
): Promise<TeamIdentity | null> {
	const { Brand, DomainVerification, client } = await connectedDb();
	const [domain, brand, org] = await Promise.all([
		DomainVerification.findOne({ orgId, status: "verified" })
			.sort({ verifiedAt: 1 })
			.select("domain")
			.lean<{ domain: string } | null>(),
		Brand.findOne({ orgId })
			.sort({ verified: -1, name: 1 })
			.select("name slug logo")
			.lean<{ logo?: string; name: string; slug: string } | null>(),
		client
			.db()
			.collection("organization")
			.findOne<{ logo?: string | null; name?: string }>(teamsById([orgId])),
	]);
	if (!domain) {
		return null;
	}
	const logo = brand?.logo ?? org?.logo ?? undefined;
	return {
		companyName: brand?.name ?? org?.name ?? domain.domain,
		companyDomain: domain.domain,
		...(logo ? { companyLogo: logo } : {}),
		...(brand?.slug ? { brandSlug: brand.slug } : {}),
	};
}

export interface PostingTeam {
	canPost: boolean;
	id: string;
	name: string;
	role: string;
	slug: string;
	verified: boolean;
}

interface Membership {
	organizationId: unknown;
	role: string;
}

/** The person's member rows, whichever way their id is stored. */
async function membershipsOf(userId: string): Promise<Membership[]> {
	const { client } = await connectedDb();
	return await client
		.db()
		.collection("member")
		.find<Membership>({ userId: { $in: storedIds([userId]) } })
		.toArray();
}

/** The ids of every team the person is in, whatever their role. */
export async function teamIdsOf(userId: string): Promise<string[]> {
	return (await membershipsOf(userId)).map((m) => String(m.organizationId));
}

/**
 * The signed-in person's teams, each with whether it may post a job now:
 * an owner or admin of a team with a verified domain.
 */
export async function postingTeams(userId: string): Promise<PostingTeam[]> {
	const members = await membershipsOf(userId);
	if (members.length === 0) {
		return [];
	}
	const { client } = await connectedDb();
	const db = client.db();
	const ids = members.map((m) => String(m.organizationId));
	const [orgs, verified] = await Promise.all([
		db
			.collection("organization")
			.find<{ _id?: unknown; id?: string; name: string; slug: string }>(
				teamsById(ids)
			)
			.toArray(),
		verifiedOrgIds(),
	]);
	return orgs.map((org) => {
		const id = teamIdOf(org);
		const role = members.find((m) => String(m.organizationId) === id)?.role;
		const isVerified = verified.includes(id);
		return {
			id,
			name: org.name,
			slug: org.slug,
			role: role ?? "member",
			verified: isVerified,
			canPost: isVerified && (role === "owner" || role === "admin"),
		};
	});
}

export interface CandidateState {
	/** What a match reads, or null when not open to work. */
	candidate: MatchCandidate | null;
	/** False when the person has no builder profile yet. */
	hasProfile: boolean;
}

/**
 * Whether the person has a profile, and when they are open to work, what
 * they put on Update Night that a match reads.
 */
export async function candidateState(userId: string): Promise<CandidateState> {
	const { BuilderProfile, SharedStack, ShowcaseProject } = await connectedDb();
	const profile = await BuilderProfile.findOne({ userId })
		.select("skills location openToWork")
		.lean<{ location?: string; openToWork?: boolean; skills?: string[] }>();
	if (!profile?.openToWork) {
		return { candidate: null, hasProfile: Boolean(profile) };
	}
	const [stacks, projects] = await Promise.all([
		SharedStack.find({ ownerId: userId })
			.select("items.name")
			.limit(20)
			.lean<{ items?: { name: string }[] }[]>(),
		ShowcaseProject.find({ ownerId: userId, status: "published" })
			.select("title tags category")
			.limit(30)
			.lean<{ category?: string; tags?: string[]; title: string }[]>(),
	]);
	return {
		hasProfile: true,
		candidate: {
			skills: profile.skills ?? [],
			location: profile.location ?? "",
			stack: stacks.flatMap((s) => (s.items ?? []).map((item) => item.name)),
			projects: projects.map((p) => ({
				title: p.title,
				tags: [...(p.tags ?? []), ...(p.category ? [p.category] : [])],
			})),
		},
	};
}

/**
 * What a person put on Update Night that a match reads, or null when they
 * have no profile or are not open to work.
 */
export async function matchCandidate(
	userId: string
): Promise<MatchCandidate | null> {
	return (await candidateState(userId)).candidate;
}

/**
 * Turns "open to work" on or off on the person's builder profile. False
 * when they have no profile, which is made on the profile page instead.
 */
export async function setOpenToWork(
	userId: string,
	openToWork: boolean
): Promise<boolean> {
	const { BuilderProfile } = await connectedDb();
	const result = await BuilderProfile.updateOne(
		{ userId },
		{ $set: { openToWork } }
	);
	return result.matchedCount > 0;
}

/**
 * The listed jobs that fit a person, best first, each with its reasons.
 * Jobs of the person's own teams are left out: those are not offers to them.
 */
export async function matchesFor(
	who: MatchCandidate,
	userId: string,
	limit = 20,
	now: Date = new Date()
): Promise<JobMatch[]> {
	const { Job } = await connectedDb();
	const [filter, teams] = await Promise.all([
		listedFilter({}, now),
		teamIdsOf(userId),
	]);
	const rows = await Job.find(filter)
		.sort({ createdAt: -1 })
		.limit(500)
		.lean<JobRow[]>();
	const best = rows
		.filter((row) => !teams.includes(row.orgId) && row.createdBy !== userId)
		.map((row) => ({ row, ...matchJob(row, who) }))
		.filter((m) => m.score > 0)
		.sort((a, b) => b.score - a.score)
		.slice(0, limit);
	const posters = await verifiedPosterJobs(best.map(({ row }) => row));
	return best.map(({ row, score, reasons }) => ({
		job: publicJob(row, now, posters.has(String(row._id))),
		score,
		reasons,
	}));
}
