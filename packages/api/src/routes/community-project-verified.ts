import type { ShowcaseProjectRecord } from "@updatenight/db";
import { normalizeDomain } from "../lib/domain-verify.ts";
import {
	domainCovers,
	isUnprovableHost,
	parentDomains,
} from "../lib/shared-hosts.ts";
import { storedIds } from "../lib/stored-ids.ts";
import { publicProject } from "./community-public-shapes.ts";

/**
 * The Verified badge of showcase projects. It is worked out from the
 * verified domains on every read and never stored on the project, so it goes
 * the moment a proof lapses or a project's website is on another domain. A
 * project has it when its owner proved the domain of its website, or when a
 * team the owner is a member of did.
 */

/** On unless PROJECT_DOMAINS_ENABLED says no. */
export function projectDomainsOn(
	source: Record<string, string | undefined> = process.env
): boolean {
	const value = source.PROJECT_DOMAINS_ENABLED?.trim().toLowerCase();
	return !(value === "false" || value === "0" || value === "off");
}

/** The holder of a proof one person made for their own projects. */
export function personHolder(userId: string): string {
	return `user:${userId}`;
}

/** The domain a project's website is on, without "www.", or null. */
export function projectDomain(
	project: Pick<ShowcaseProjectRecord, "demoUrl">
): string | null {
	return project.demoUrl ? normalizeDomain(project.demoUrl) : null;
}

export interface ProjectBadge {
	domain: string;
	/** When the domain was proven, as an ISO date. */
	since: string;
}

type BadgeFields = Pick<ShowcaseProjectRecord, "_id" | "demoUrl" | "ownerId">;

interface ProofRow {
	domain: string;
	orgId: string;
	verifiedAt: Date;
}

/** "team person" for each membership between these teams and people. */
async function memberships(teams: string[], people: string[]) {
	const { client } = await import("@updatenight/db");
	const rows = await client
		.db()
		.collection("member")
		.find<{ organizationId: unknown; userId: unknown }>({
			organizationId: { $in: storedIds(teams) },
			userId: { $in: storedIds(people) },
		})
		.toArray();
	return new Set(
		rows.map((row) => `${String(row.organizationId)} ${String(row.userId)}`)
	);
}

async function readBadges(
	projects: readonly BadgeFields[]
): Promise<Map<string, ProjectBadge>> {
	const badges = new Map<string, ProjectBadge>();
	const sites = projects.flatMap((project) => {
		const host = projectDomain(project);
		return host && !isUnprovableHost(host) ? [{ host, project }] : [];
	});
	if (sites.length === 0) {
		return badges;
	}
	const names = new Set(sites.flatMap(({ host }) => parentDomains(host)));
	const { DomainVerification } = await import("@updatenight/db");
	const proofs = await DomainVerification.find({
		domain: { $in: [...names] },
		status: "verified",
	})
		.select("orgId domain verifiedAt")
		.sort({ verifiedAt: 1 })
		.lean<ProofRow[]>();
	const teams = proofs
		.map((proof) => proof.orgId)
		.filter((holder) => !holder.startsWith(personHolder("")));
	const members =
		teams.length > 0
			? await memberships(
					[...new Set(teams)],
					[...new Set(sites.map(({ project }) => project.ownerId))]
				)
			: new Set<string>();
	for (const { host, project } of sites) {
		const proof = proofs.find(
			(row) =>
				domainCovers(row.domain, host) &&
				(row.orgId === personHolder(project.ownerId) ||
					members.has(`${row.orgId} ${project.ownerId}`))
		);
		if (proof) {
			badges.set(String(project._id), {
				domain: proof.domain,
				since: new Date(proof.verifiedAt).toISOString(),
			});
		}
	}
	return badges;
}

/**
 * The badges of these projects, by project id. A failed read shows no
 * badges: the projects still list.
 */
export async function projectBadges(
	projects: readonly BadgeFields[]
): Promise<Map<string, ProjectBadge>> {
	if (!projectDomainsOn()) {
		return new Map();
	}
	try {
		return await readBadges(projects);
	} catch (error) {
		const name = error instanceof Error ? error.name : "unknown error";
		console.error(`[community] could not read project badges: ${name}`);
		return new Map();
	}
}

/** Projects as anyone may see them, each with its badge when it has one. */
export async function publicProjects(
	projects: readonly ShowcaseProjectRecord[]
) {
	const badges = await projectBadges(projects);
	return projects.map((project) => {
		const verified = badges.get(String(project._id));
		return { ...publicProject(project), ...(verified ? { verified } : {}) };
	});
}
