"use server";

import { getSession } from "@updatenight/auth";
import { headers } from "next/headers";

const OG_TITLE_RE = /<meta[^>]+property="og:title"[^>]+content="([^"]+)"/i;
const TITLE_RE = /<title[^>]*>([^<]+)<\/title>/i;
const OG_DESC_RE =
	/<meta[^>]+(?:property="og:description"|name="description")[^>]+content="([^"]+)"/i;
const OG_IMAGE_RE = /<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i;

interface OrgToolRow {
	_id: string;
	createdAt: string;
	name?: string;
	ogImage?: string;
	ownedByOrg: boolean;
	status: string;
	submittedPublicly: boolean;
	tagline?: string;
	url: string;
}

async function requireOrgMember(orgId: string) {
	const requestHeaders = await headers();
	const session = await getSession(
		new Request("http://localhost", { headers: requestHeaders })
	);
	if (!session?.user) {
		throw new Error("Not authenticated");
	}
	const { auth } = await import("@updatenight/auth");
	// biome-ignore lint/suspicious/noExplicitAny: better-auth untyped
	const orgs = (await (auth.api as any).listOrganizations({
		headers: requestHeaders,
	})) as { id: string }[];
	if (!orgs.some((o) => o.id === orgId)) {
		throw new Error("Not a member of this organization");
	}
	return { userId: session.user.id, requestHeaders };
}

export async function fetchOrgToolsAction(
	orgId: string
): Promise<OrgToolRow[]> {
	await requireOrgMember(orgId);
	const { connectMongo, OrgTool } = await import("@updatenight/db");
	await connectMongo();
	const tools = await OrgTool.find({ orgId }).sort({ createdAt: -1 }).lean();
	// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
	return (tools as any[]).map((t) => ({
		_id: t._id.toString(),
		url: t.url,
		name: t.name,
		tagline: t.tagline,
		ogImage: t.ogImage,
		ownedByOrg: t.ownedByOrg ?? false,
		status: t.status ?? "draft",
		submittedPublicly: t.submittedPublicly ?? false,
		createdAt: new Date(t.createdAt).toISOString(),
	}));
}

export async function addOrgToolAction(
	orgId: string,
	url: string,
	ownedByOrg: boolean
): Promise<{ ok: boolean; error?: string }> {
	try {
		await requireOrgMember(orgId);
		const { connectMongo, OrgTool } = await import("@updatenight/db");
		await connectMongo();

		const existing = await OrgTool.findOne({ orgId, url });
		if (existing) {
			return { ok: false, error: "This URL is already in your private tools." };
		}

		let name: string | undefined;
		let tagline: string | undefined;
		let ogImage: string | undefined;
		try {
			const res = await fetch(url, {
				headers: { "User-Agent": "UpdateNight/1.0" },
				signal: AbortSignal.timeout(8000),
			});
			const html = await res.text();
			const titleMatch = OG_TITLE_RE.exec(html) ?? TITLE_RE.exec(html);
			const descMatch = OG_DESC_RE.exec(html);
			const imgMatch = OG_IMAGE_RE.exec(html);
			name = titleMatch?.[1]?.trim();
			tagline = descMatch?.[1]?.trim();
			ogImage = imgMatch?.[1]?.trim();
		} catch {
			// best-effort — proceed without OG data
		}

		await OrgTool.create({ orgId, url, name, tagline, ogImage, ownedByOrg });
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Failed to add tool.",
		};
	}
}

export async function deleteOrgToolAction(
	orgId: string,
	orgToolId: string
): Promise<{ ok: boolean; error?: string }> {
	try {
		await requireOrgMember(orgId);
		const { connectMongo, OrgTool } = await import("@updatenight/db");
		await connectMongo();
		await OrgTool.findOneAndDelete({ _id: orgToolId, orgId });
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Failed to delete tool.",
		};
	}
}

export async function submitOrgToolPubliclyAction(
	orgId: string,
	orgToolId: string
): Promise<{ ok: boolean; error?: string }> {
	try {
		const { userId } = await requireOrgMember(orgId);
		const { connectMongo, OrgTool, ToolRequest } = await import(
			"@updatenight/db"
		);
		await connectMongo();
		const rawTool = await OrgTool.findOne({ _id: orgToolId, orgId }).lean();
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		const tool = rawTool as any;
		if (!tool) {
			return { ok: false, error: "Tool not found." };
		}
		if (tool.submittedPublicly) {
			return { ok: false, error: "Already submitted for public review." };
		}
		await Promise.all([
			ToolRequest.create({
				url: tool.url,
				ogTitle: tool.name,
				ogImage: tool.ogImage,
				userId,
				orgId,
			}),
			OrgTool.findByIdAndUpdate(orgToolId, {
				$set: { submittedPublicly: true },
			}),
		]);
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Failed to submit.",
		};
	}
}
