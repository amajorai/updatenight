import { zValidator } from "@hono/zod-validator";
import { isObjectId } from "@updatenight/db/object-id";
import { Hono } from "hono";
import { z } from "zod";
import { connectedDb } from "../lib/connected-db.ts";
import {
	DNS_SUBDOMAIN,
	newDomainToken,
	normalizeDomain,
	proofValue,
	WELL_KNOWN_PATH,
} from "../lib/domain-verify.ts";
import {
	liveDomainReaders,
	runStoredCheck,
	syncOrgBadges,
} from "../lib/domain-verify-store.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";
import { assertOrgMember } from "./organizations.ts";

/** Domains one team may hold at once. */
export const MAX_DOMAINS_PER_ORG = 10;
/** A team asks for a check at most this often per domain. */
export const CHECK_COOLDOWN_MS = 10_000;

const orgDomains = new Hono<AppEnv>();

orgDomains.use("/:orgId/domains", requireUserMiddleware());
orgDomains.use("/:orgId/domains/*", requireUserMiddleware());

interface DomainDoc {
	_id: unknown;
	createdAt?: Date;
	domain: string;
	failCount?: number | null;
	lastCheckedAt?: Date | null;
	lastOkAt?: Date | null;
	method?: string | null;
	orgId: string;
	status: string;
	token: string;
	verifiedAt?: Date | null;
}

/** A domain as the team's settings page shows it, with what to publish. */
export function domainShape(row: DomainDoc) {
	return {
		_id: String(row._id),
		domain: row.domain,
		status: row.status,
		method: row.method ?? null,
		verifiedAt: row.verifiedAt ?? null,
		lastCheckedAt: row.lastCheckedAt ?? null,
		failCount: row.failCount ?? 0,
		proof: {
			value: proofValue(row.token),
			token: row.token,
			dnsNames: [row.domain, `${DNS_SUBDOMAIN}.${row.domain}`],
			fileUrl: `https://${row.domain}${WELL_KNOWN_PATH}`,
			metaTag: `<meta name="updatenight-verification" content="${row.token}">`,
		},
	};
}

async function memberRole(userId: string, orgId: string) {
	const member = await assertOrgMember(userId, orgId);
	return member?.role ?? null;
}

const canManage = (role: string | null) => role === "owner" || role === "admin";

// GET /organizations/:orgId/domains lists the team's domains.
orgDomains.get("/:orgId/domains", async (c) => {
	const user = c.get("user") as { id: string };
	const { orgId } = c.req.param();
	if (!(await memberRole(user.id, orgId))) {
		return c.json({ error: "Forbidden" }, 403);
	}
	const { DomainVerification } = await connectedDb();
	const rows = await DomainVerification.find({ orgId })
		.sort({ createdAt: 1 })
		.lean<DomainDoc[]>();
	return c.json(rows.map(domainShape));
});

// POST /organizations/:orgId/domains adds a domain to prove.
orgDomains.post(
	"/:orgId/domains",
	zValidator("json", z.object({ domain: z.string().min(1).max(300) })),
	async (c) => {
		const user = c.get("user") as { id: string };
		const { orgId } = c.req.param();
		if (!canManage(await memberRole(user.id, orgId))) {
			return c.json({ error: "Only owners and admins can add a domain." }, 403);
		}
		const domain = normalizeDomain(c.req.valid("json").domain);
		if (!domain) {
			return c.json(
				{ error: "Enter a domain name like acme.com, without a path." },
				400
			);
		}
		const { DomainVerification } = await connectedDb();
		const count = await DomainVerification.countDocuments({ orgId });
		if (count >= MAX_DOMAINS_PER_ORG) {
			return c.json(
				{ error: `A team can hold ${MAX_DOMAINS_PER_ORG} domains.` },
				409
			);
		}
		const existing = await DomainVerification.findOne({ orgId, domain }).lean();
		if (existing) {
			return c.json({ error: `${domain} is already on your list.` }, 409);
		}
		try {
			const created = await DomainVerification.create({
				orgId,
				domain,
				token: newDomainToken(),
				createdBy: user.id,
			});
			return c.json(domainShape(created.toObject() as DomainDoc), 201);
		} catch (error) {
			if ((error as { code?: number }).code === 11_000) {
				return c.json({ error: `${domain} is already on your list.` }, 409);
			}
			throw error;
		}
	}
);

async function findOwnDomain(orgId: string, id: string) {
	if (!isObjectId(id)) {
		return null;
	}
	const { DomainVerification } = await connectedDb();
	return await DomainVerification.findOne({ _id: id, orgId }).lean<DomainDoc>();
}

// POST /organizations/:orgId/domains/:id/check looks for the proof now.
orgDomains.post("/:orgId/domains/:id/check", async (c) => {
	const user = c.get("user") as { id: string };
	const { orgId, id } = c.req.param();
	if (!(await memberRole(user.id, orgId))) {
		return c.json({ error: "Forbidden" }, 403);
	}
	const row = await findOwnDomain(orgId, id);
	if (!row) {
		return c.json({ error: "Not found" }, 404);
	}
	const last = row.lastCheckedAt ? new Date(row.lastCheckedAt).getTime() : 0;
	if (Date.now() - last < CHECK_COOLDOWN_MS) {
		return c.json({ error: "Checked a moment ago. Try again shortly." }, 429);
	}
	const result = await runStoredCheck(row, liveDomainReaders());
	const { DomainVerification } = await connectedDb();
	const fresh = await DomainVerification.findById(row._id).lean<DomainDoc>();
	return c.json({ found: result.ok, domain: domainShape(fresh ?? row) });
});

// DELETE /organizations/:orgId/domains/:id removes a domain and its badge.
orgDomains.delete("/:orgId/domains/:id", async (c) => {
	const user = c.get("user") as { id: string };
	const { orgId, id } = c.req.param();
	if (!canManage(await memberRole(user.id, orgId))) {
		return c.json(
			{ error: "Only owners and admins can remove a domain." },
			403
		);
	}
	if (!isObjectId(id)) {
		return c.json({ error: "Not found" }, 404);
	}
	const { DomainVerification } = await connectedDb();
	const deleted = await DomainVerification.findOneAndDelete({ _id: id, orgId });
	if (!deleted) {
		return c.json({ error: "Not found" }, 404);
	}
	await syncOrgBadges(orgId);
	return c.json({ ok: true });
});

export { orgDomains };
