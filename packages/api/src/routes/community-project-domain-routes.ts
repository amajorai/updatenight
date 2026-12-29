import type { ShowcaseProjectRecord } from "@updatenight/db";
import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import { isObjectId } from "@updatenight/db/object-id";
import { type Context, Hono } from "hono";
import {
	CHECK_COOLDOWN_MS,
	type DomainDoc,
	domainShape,
} from "../lib/domain-shape.ts";
import { newDomainToken } from "../lib/domain-verify.ts";
import {
	liveDomainReaders,
	runStoredCheck,
} from "../lib/domain-verify-store.ts";
import { isUnprovableHost, onSharedHost } from "../lib/shared-hosts.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";
import {
	personHolder,
	projectBadges,
	projectDomain,
	projectDomainsOn,
} from "./community-project-verified.ts";
import { overWriteBudget, TOO_MANY_WRITES } from "./community-write-budget.ts";

/**
 * A project's owner proves the domain of the project's website. The domain
 * always comes from the stored project, never from the request, and the
 * proof is checked and read again like a team's (domain-verify.ts). One
 * proof serves every project of that person on the same domain. Mounted at
 * "/" by community.ts.
 */

/** Domains one person may hold at once. */
export const MAX_DOMAINS_PER_PERSON = 20;

const community = new Hono<AppEnv>();

community.use("/projects/:projectId/domain", requireUserMiddleware());
community.use("/projects/:projectId/domain/*", requireUserMiddleware());

/** The project when the signed-in person owns it, else null. */
async function ownProject(c: Context<AppEnv>) {
	const user = c.get("user");
	const projectId = c.req.param("projectId") ?? "";
	if (!(user && projectDomainsOn() && isObjectId(projectId))) {
		return null;
	}
	const { ShowcaseProject } = await import("@updatenight/db");
	return await ShowcaseProject.findOne({
		_id: projectId,
		ownerId: user.id,
		status: "published",
	}).lean<ShowcaseProjectRecord | null>();
}

const NOT_FOUND = { error: "Project not found." } as const;
const NO_PROOF = {
	error: "Start with a proof for this domain first.",
} as const;

async function storedProof(
	ownerId: string,
	domain: string
): Promise<DomainDoc | null> {
	const { DomainVerification } = await import("@updatenight/db");
	return await DomainVerification.findOne({
		orgId: personHolder(ownerId),
		domain,
	}).lean<DomainDoc | null>();
}

/** What the owner sees: the domain, their proof of it and the badge now. */
async function domainState(
	project: ShowcaseProjectRecord,
	known?: DomainDoc | null
) {
	const domain = projectDomain(project);
	const provable = Boolean(domain && !isUnprovableHost(domain));
	const [record, badges] = await Promise.all([
		known === undefined && domain
			? storedProof(project.ownerId, domain)
			: (known ?? null),
		projectBadges([project]),
	]);
	return {
		domain,
		provable,
		/** On a hosting platform there is no DNS of your own to edit. */
		sharedHost: Boolean(domain && onSharedHost(domain)),
		verified: badges.get(String(project._id)) ?? null,
		record: record ? domainShape(record) : null,
	};
}

// GET /projects/:projectId/domain is the state of the proof, for the owner.
community.get("/projects/:projectId/domain", async (c) => {
	const project = await ownProject(c);
	if (!project) {
		return c.json(NOT_FOUND, 404);
	}
	c.header("Cache-Control", "private, no-store");
	return c.json(await domainState(project));
});

/** The person's row for the domain; asking again answers the same one. */
async function startProof(
	ownerId: string,
	domain: string
): Promise<DomainDoc | null> {
	const { DomainVerification } = await import("@updatenight/db");
	const orgId = personHolder(ownerId);
	try {
		return await DomainVerification.findOneAndUpdate(
			{ orgId, domain },
			{
				$setOnInsert: {
					orgId,
					domain,
					token: newDomainToken(),
					createdBy: ownerId,
				},
			},
			{ new: true, setDefaultsOnInsert: true, upsert: true }
		).lean<DomainDoc | null>();
	} catch (error) {
		if (isDuplicateKeyError(error)) {
			return await storedProof(ownerId, domain);
		}
		throw error;
	}
}

// POST /projects/:projectId/domain starts a proof of the website's domain.
community.post("/projects/:projectId/domain", async (c) => {
	const project = await ownProject(c);
	if (!project) {
		return c.json(NOT_FOUND, 404);
	}
	const domain = projectDomain(project);
	if (!domain) {
		return c.json({ error: "This project has no website to verify." }, 409);
	}
	if (isUnprovableHost(domain)) {
		return c.json(
			{ error: `${domain} is shared by many people, so it can't be verified.` },
			409
		);
	}
	const existing = await storedProof(project.ownerId, domain);
	if (existing) {
		return c.json(await domainState(project, existing));
	}
	const { DomainVerification } = await import("@updatenight/db");
	const held = await DomainVerification.countDocuments({
		orgId: personHolder(project.ownerId),
	});
	if (held >= MAX_DOMAINS_PER_PERSON) {
		return c.json(
			{
				error: `You can hold ${MAX_DOMAINS_PER_PERSON} domains. Remove one first.`,
			},
			409
		);
	}
	if (await overWriteBudget("project", project.ownerId)) {
		return c.json(TOO_MANY_WRITES, 429);
	}
	const started = await startProof(project.ownerId, domain);
	return c.json(await domainState(project, started), 201);
});

// POST /projects/:projectId/domain/check looks for the proof now.
community.post("/projects/:projectId/domain/check", async (c) => {
	const project = await ownProject(c);
	if (!project) {
		return c.json(NOT_FOUND, 404);
	}
	const domain = projectDomain(project);
	const record = domain ? await storedProof(project.ownerId, domain) : null;
	if (!record) {
		return c.json(NO_PROOF, 404);
	}
	const { DomainVerification } = await import("@updatenight/db");
	const now = new Date();
	// Taking the turn and noting the time is one write, so two checks at once
	// cannot both pass.
	const turn = await DomainVerification.findOneAndUpdate(
		{
			_id: record._id,
			$or: [
				{ lastCheckedAt: null },
				{
					lastCheckedAt: { $lte: new Date(now.getTime() - CHECK_COOLDOWN_MS) },
				},
			],
		},
		{ $set: { lastCheckedAt: now } },
		{ new: true }
	).lean<DomainDoc | null>();
	if (!turn) {
		return c.json({ error: "Checked a moment ago. Try again shortly." }, 429);
	}
	const result = await runStoredCheck(turn, liveDomainReaders(), now);
	return c.json({ found: result.ok, ...(await domainState(project)) });
});

// DELETE /projects/:projectId/domain removes the proof, and the badge of
// every project of this person that it carried.
community.delete("/projects/:projectId/domain", async (c) => {
	const project = await ownProject(c);
	if (!project) {
		return c.json(NOT_FOUND, 404);
	}
	const domain = projectDomain(project);
	if (domain) {
		const { DomainVerification } = await import("@updatenight/db");
		await DomainVerification.deleteOne({
			orgId: personHolder(project.ownerId),
			domain,
		});
	}
	return c.json(await domainState(project, null));
});

export { community as communityProjectDomainRoutes };
