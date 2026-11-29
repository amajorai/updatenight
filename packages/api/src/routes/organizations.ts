import {
	DeleteObjectCommand,
	PutObjectCommand,
	S3Client,
} from "@aws-sdk/client-s3";
import { zValidator } from "@hono/zod-validator";
import { fetchPreview, previewMetadata } from "@updatenight/api/preview";
import { Hono } from "hono";
import { z } from "zod";
import {
	PublicWriteLimitError,
	submitPublicTool,
} from "../lib/public-writes.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";

const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const MAX_SIZE = 5 * 1024 * 1024; // 5MB

/**
 * The storage key of a stored logo of this organization, or null. The logo
 * field can be set to any URL through the organization API, so only a key
 * inside the folder of the organization may ever be deleted.
 */
function ownLogoKey(
	logo: string | null | undefined,
	publicUrl: string,
	orgId: string
): string | null {
	const prefix = `${publicUrl}/`;
	if (!logo?.startsWith(prefix)) {
		return null;
	}
	const key = logo.slice(prefix.length);
	return key.startsWith(`org-logos/${orgId}/`) ? key : null;
}

const organizations = new Hono<AppEnv>();

organizations.use("*", requireUserMiddleware());

// Verify the authenticated user is a member (any role) of the given org.
// better-auth stores org members in the `member` collection via the MongoDB adapter.
export async function assertOrgMember(
	userId: string,
	organizationId: string
): Promise<{ role: string } | null> {
	// Loaded on demand: admin and brand routes import this helper, and their
	// callers should not need the whole database package at module load.
	const { client } = await import("@updatenight/db");
	const db = client.db();
	const member = await db
		.collection("member")
		.findOne({ organizationId, userId });
	return member ? { role: member.role as string } : null;
}

// ─── Team library ────────────────────────────────────────────────────────────
// GET /organizations/:orgId/library
organizations.get("/:orgId/library", async (c) => {
	const user = c.get("user") as { id: string };
	const { orgId } = c.req.param();

	const member = await assertOrgMember(user.id, orgId);
	if (!member) {
		return c.json({ error: "Forbidden" }, 403);
	}

	const { Save } = await import("@updatenight/db");
	const saves = await Save.find({ organizationId: orgId })
		.sort({ createdAt: -1 })
		.populate("entryId")
		.lean();
	return c.json(saves);
});

// POST /organizations/:orgId/library
organizations.post(
	"/:orgId/library",
	zValidator(
		"json",
		z.object({
			entryId: z.string().min(1),
			tags: z.array(z.string()).default([]),
			note: z.string().max(4096).optional(),
		})
	),
	async (c) => {
		const user = c.get("user") as { id: string };
		const { orgId } = c.req.param();

		const member = await assertOrgMember(user.id, orgId);
		if (!member) {
			return c.json({ error: "Forbidden" }, 403);
		}

		const { Save } = await import("@updatenight/db");
		const body = c.req.valid("json");

		const existing = await Save.findOne({
			organizationId: orgId,
			entryId: body.entryId,
		});
		if (existing) {
			return c.json({ error: "Already in team library" }, 409);
		}

		const save = await Save.create({
			userId: user.id,
			organizationId: orgId,
			...body,
		});
		return c.json(save, 201);
	}
);

// PATCH /organizations/:orgId/library/:saveId
organizations.patch(
	"/:orgId/library/:saveId",
	zValidator(
		"json",
		z.object({
			tags: z.array(z.string()).optional(),
			note: z.string().max(4096).optional(),
		})
	),
	async (c) => {
		const user = c.get("user") as { id: string };
		const { orgId, saveId } = c.req.param();

		const member = await assertOrgMember(user.id, orgId);
		if (!member) {
			return c.json({ error: "Forbidden" }, 403);
		}

		const { Save } = await import("@updatenight/db");

		// Only the member who added it (or org admins/owners) can edit
		const query =
			member.role === "member"
				? { _id: saveId, organizationId: orgId, userId: user.id }
				: { _id: saveId, organizationId: orgId };

		const save = await Save.findOneAndUpdate(query, c.req.valid("json"), {
			new: true,
		});
		if (!save) {
			return c.json({ error: "Not found" }, 404);
		}
		return c.json(save);
	}
);

// DELETE /organizations/:orgId/library/:saveId
organizations.delete("/:orgId/library/:saveId", async (c) => {
	const user = c.get("user") as { id: string };
	const { orgId, saveId } = c.req.param();

	const member = await assertOrgMember(user.id, orgId);
	if (!member) {
		return c.json({ error: "Forbidden" }, 403);
	}

	const { Save } = await import("@updatenight/db");

	// Members can only remove saves they added; admins/owners can remove any
	const query =
		member.role === "member"
			? { _id: saveId, organizationId: orgId, userId: user.id }
			: { _id: saveId, organizationId: orgId };

	const deleted = await Save.findOneAndDelete(query);
	if (!deleted) {
		return c.json({ error: "Not found" }, 404);
	}
	return c.json({ ok: true });
});

// GET /organizations/:orgId/library/check?entryId=
organizations.get("/:orgId/library/check", async (c) => {
	const user = c.get("user") as { id: string };
	const { orgId } = c.req.param();
	const entryId = c.req.query("entryId");

	const member = await assertOrgMember(user.id, orgId);
	if (!member) {
		return c.json({ error: "Forbidden" }, 403);
	}

	const { Save } = await import("@updatenight/db");
	const [save] = await Save.find({ organizationId: orgId, entryId })
		.select("_id")
		.limit(1)
		.lean();

	if (!save) {
		return c.json({ saved: false });
	}
	return c.json({
		saved: true,
		saveId: String(save._id),
	});
});

// POST /organizations/:orgId/logo — upload org logo
organizations.post("/:orgId/logo", async (c) => {
	const user = c.get("user") as { id: string };
	const { orgId } = c.req.param();

	const member = await assertOrgMember(user.id, orgId);
	if (!member || (member.role !== "owner" && member.role !== "admin")) {
		return c.json({ error: "Forbidden" }, 403);
	}

	const { env } = await import("@updatenight/env/server");

	if (
		!(
			env.R2_ACCOUNT_ID &&
			env.R2_ACCESS_KEY_ID &&
			env.R2_SECRET_ACCESS_KEY &&
			env.R2_BUCKET &&
			env.R2_PUBLIC_URL
		)
	) {
		return c.json({ error: "Storage not configured" }, 503);
	}

	const formData = await c.req.formData();
	const file = formData.get("logo");

	if (!(file instanceof File)) {
		return c.json({ error: "No file provided" }, 400);
	}
	if (!ALLOWED_TYPES.includes(file.type)) {
		return c.json(
			{ error: "Invalid file type. Use JPEG, PNG, WebP, or GIF" },
			400
		);
	}
	if (file.size > MAX_SIZE) {
		return c.json({ error: "File too large. Max 5MB" }, 400);
	}

	const { client } = await import("@updatenight/db");
	const existingOrg = await client
		.db()
		.collection("organization")
		.findOne({ id: orgId });

	const ext = file.type.split("/")[1].replace("jpeg", "jpg");
	const key = `org-logos/${orgId}/${crypto.randomUUID()}.${ext}`;

	const s3 = new S3Client({
		region: "auto",
		endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
		credentials: {
			accessKeyId: env.R2_ACCESS_KEY_ID,
			secretAccessKey: env.R2_SECRET_ACCESS_KEY,
		},
	});

	const bytes = await file.arrayBuffer();
	try {
		await s3.send(
			new PutObjectCommand({
				Bucket: env.R2_BUCKET,
				Key: key,
				Body: new Uint8Array(bytes),
				ContentType: file.type,
			})
		);
	} catch (err) {
		// The provider text can name the account or the bucket.
		console.error(
			"[organizations] logo upload failed:",
			err instanceof Error ? err.name : "unknown"
		);
		return c.json({ error: "Storage error" }, 502);
	}

	// Delete the old logo if it is one of this organization's stored files
	const oldKey = ownLogoKey(
		(existingOrg as { logo?: string } | null)?.logo,
		env.R2_PUBLIC_URL,
		orgId
	);
	if (oldKey) {
		try {
			await s3.send(
				new DeleteObjectCommand({ Bucket: env.R2_BUCKET, Key: oldKey })
			);
		} catch {
			// non-fatal
		}
	}

	const imageUrl = `${env.R2_PUBLIC_URL}/${key}`;

	const { auth } = await import("@updatenight/auth");
	await auth.api.updateOrganization({
		body: { organizationId: orgId, data: { logo: imageUrl } },
		headers: c.req.raw.headers,
	});

	return c.json({ logo: imageUrl });
});

// DELETE /organizations/:orgId/logo — remove org logo
organizations.delete("/:orgId/logo", async (c) => {
	const user = c.get("user") as { id: string };
	const { orgId } = c.req.param();

	const member = await assertOrgMember(user.id, orgId);
	if (!member || (member.role !== "owner" && member.role !== "admin")) {
		return c.json({ error: "Forbidden" }, 403);
	}

	const { env } = await import("@updatenight/env/server");

	const { client } = await import("@updatenight/db");
	const existingOrg = await client
		.db()
		.collection("organization")
		.findOne({ id: orgId });

	const currentLogo = (existingOrg as { logo?: string } | null)?.logo;

	// Only delete from R2 if the logo is one of this organization's files
	const key = env.R2_PUBLIC_URL
		? ownLogoKey(currentLogo, env.R2_PUBLIC_URL, orgId)
		: null;
	if (
		key &&
		env.R2_ACCOUNT_ID &&
		env.R2_ACCESS_KEY_ID &&
		env.R2_SECRET_ACCESS_KEY &&
		env.R2_BUCKET
	) {
		const s3 = new S3Client({
			region: "auto",
			endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
			credentials: {
				accessKeyId: env.R2_ACCESS_KEY_ID,
				secretAccessKey: env.R2_SECRET_ACCESS_KEY,
			},
		});
		try {
			await s3.send(
				new DeleteObjectCommand({ Bucket: env.R2_BUCKET, Key: key })
			);
		} catch {
			// non-fatal
		}
	}

	const { auth } = await import("@updatenight/auth");
	await auth.api.updateOrganization({
		body: { organizationId: orgId, data: { logo: "" } },
		headers: c.req.raw.headers,
	});

	return c.json({ ok: true });
});

// ─── Org Tools ───────────────────────────────────────────────────────────────

const OG_TITLE_RE = /<meta[^>]+property="og:title"[^>]+content="([^"]+)"/i;
const TITLE_RE = /<title[^>]*>([^<]+)<\/title>/i;
const OG_DESC_RE =
	/<meta[^>]+(?:property="og:description"|name="description")[^>]+content="([^"]+)"/i;
const OG_IMAGE_RE = /<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i;

// GET /organizations/:orgId/tools — list org tools
organizations.get("/:orgId/tools", async (c) => {
	const user = c.get("user") as { id: string };
	const { orgId } = c.req.param();
	const member = await assertOrgMember(user.id, orgId);
	if (!member) {
		return c.json({ error: "Forbidden" }, 403);
	}
	const { OrgTool } = await import("@updatenight/db");
	const tools = await OrgTool.find({ orgId }).sort({ createdAt: -1 }).lean();
	return c.json(tools);
});

// POST /organizations/:orgId/tools — add a tool to org
organizations.post(
	"/:orgId/tools",
	zValidator(
		"json",
		z.object({ url: z.string().url(), ownedByOrg: z.boolean().default(false) })
	),
	async (c) => {
		const user = c.get("user") as { id: string };
		const { orgId } = c.req.param();
		const member = await assertOrgMember(user.id, orgId);
		if (!member) {
			return c.json({ error: "Forbidden" }, 403);
		}
		const { url, ownedByOrg } = c.req.valid("json");
		const { OrgTool } = await import("@updatenight/db");
		const existing = await OrgTool.findOne({ orgId, url });
		if (existing) {
			return c.json(
				{ error: "This URL is already in your private tools." },
				409
			);
		}
		let name: string | undefined;
		let tagline: string | undefined;
		let ogImage: string | undefined;
		try {
			const html = await fetchPreview(url);
			const titleMatch = OG_TITLE_RE.exec(html) ?? TITLE_RE.exec(html);
			const descMatch = OG_DESC_RE.exec(html);
			const imgMatch = OG_IMAGE_RE.exec(html);
			name = titleMatch?.[1]?.trim();
			tagline = descMatch?.[1]?.trim();
			ogImage = imgMatch?.[1]?.trim();
		} catch {
			// best-effort — proceed without OG data
		}
		const tool = await OrgTool.create({
			orgId,
			url,
			name,
			tagline,
			ogImage,
			ownedByOrg,
		});
		return c.json(tool, 201);
	}
);

// DELETE /organizations/:orgId/tools/:toolId — remove a tool from org
organizations.delete("/:orgId/tools/:toolId", async (c) => {
	const user = c.get("user") as { id: string };
	const { orgId, toolId } = c.req.param();
	const member = await assertOrgMember(user.id, orgId);
	if (!member) {
		return c.json({ error: "Forbidden" }, 403);
	}
	const { OrgTool } = await import("@updatenight/db");
	const deleted = await OrgTool.findOneAndDelete({ _id: toolId, orgId });
	if (!deleted) {
		return c.json({ error: "Not found" }, 404);
	}
	return c.json({ ok: true });
});

// POST /organizations/:orgId/tools/:toolId/submit — submit tool publicly for review
organizations.post("/:orgId/tools/:toolId/submit", async (c) => {
	const user = c.get("user") as { id: string };
	const { orgId, toolId } = c.req.param();
	const member = await assertOrgMember(user.id, orgId);
	if (!member) {
		return c.json({ error: "Forbidden" }, 403);
	}
	const { OrgTool } = await import("@updatenight/db");
	// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
	const tool = (await OrgTool.findOne({ _id: toolId, orgId }).lean()) as any;
	if (!tool) {
		return c.json({ error: "Not found" }, 404);
	}
	if (tool.submittedPublicly) {
		return c.json({ error: "Already submitted for public review." }, 409);
	}
	// Claim once before admitting a public write; concurrent submissions cannot duplicate it.
	const claimed = await OrgTool.findOneAndUpdate(
		{ _id: toolId, orgId, submittedPublicly: { $ne: true } },
		{ $set: { submittedPublicly: true } }
	);
	if (!claimed) {
		return c.json({ error: "Already submitted for public review." }, 409);
	}
	try {
		await submitPublicTool(
			{
				url: tool.url,
				...previewMetadata(tool.url, {
					ogTitle: tool.name,
					ogDescription: tool.tagline,
					ogImage: tool.ogImage,
				}),
			},
			user.id,
			orgId
		);
	} catch (error) {
		await OrgTool.updateOne(
			{ _id: toolId, orgId },
			{ $set: { submittedPublicly: false } }
		);
		if (error instanceof PublicWriteLimitError) {
			return c.json({ error: error.message }, 429);
		}
		throw error;
	}
	return c.json({ ok: true });
});

export { organizations };
