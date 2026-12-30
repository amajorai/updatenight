// What an admin may send for a directory entry: the create and the edit form.

import {
	isComponentSlug,
	isSafeComponentMediaUrl,
} from "@updatenight/types/component-library";
import {
	CATALOG_ENTRY_KINDS,
	COMPONENT_DEMO_IDS,
} from "@updatenight/types/entry";
import { z } from "zod";
import { pricingSchema, tagsSchema } from "./admin-content-schemas.ts";

export const componentPreviewSchema = z.discriminatedUnion("type", [
	z.object({ type: z.literal("demo"), demoId: z.enum(COMPONENT_DEMO_IDS) }),
	z.object({
		type: z.literal("image"),
		url: z
			.string()
			.url()
			.refine(isSafeComponentMediaUrl, "Preview media must use HTTPS"),
		background: z
			.string()
			.regex(/^#[0-9a-f]{6}$/i)
			.optional(),
	}),
	z.object({
		type: z.literal("video"),
		url: z
			.string()
			.url()
			.refine(isSafeComponentMediaUrl, "Preview media must use HTTPS"),
	}),
]);
const externalLinkSchema = z.string().url();
/** A link the form may leave empty. */
const optionalLinkSchema = z.union([externalLinkSchema, z.literal("")]);
/** On a new entry an empty link is no link. */
const newLinkSchema = optionalLinkSchema
	.optional()
	.transform((link) => link || undefined);
const entryBodySchema = z.object({
	gettingStarted: z.string().optional(),
	keyFeatures: z.array(z.string()).optional(),
	limitations: z.string().optional(),
	overview: z.string().optional(),
	useCases: z.string().optional(),
});

const entryFieldsSchema = {
	kind: z.enum(CATALOG_ENTRY_KINDS),
	slug: z.string().min(1),
	name: z.string().min(1),
	tagline: z.string().min(1),
	description: z.string().default(""),
	homepageUrl: externalLinkSchema,
	repoUrl: newLinkSchema,
	docsUrl: newLinkSchema,
	installSnippet: z.string().optional(),
	categories: z.array(z.string()).default([]),
	tags: tagsSchema.default([]),
	pricing: pricingSchema.default("unknown"),
	pricingNotes: z.string().optional(),
	discountCode: z.string().optional(),
	discountValue: z.string().optional(),
	screenshots: z.array(z.string()).default([]),
	ogImage: z.string().optional(),
	body: entryBodySchema.optional(),
	sponsored: z.boolean().default(false),
	featured: z.boolean().default(false),
	status: z.enum(["draft", "published", "archived"]).default("draft"),
	parentLibraryId: z
		.string()
		.regex(/^[a-f\d]{24}$/i)
		.optional(),
	componentSlug: z.string().optional(),
	componentPreview: componentPreviewSchema.optional(),
} satisfies z.ZodRawShape;

export const entryCreateSchema = z
	.object(entryFieldsSchema)
	.superRefine((entry, ctx) => {
		for (const [field, url] of [
			["homepageUrl", entry.homepageUrl],
			["repoUrl", entry.repoUrl],
			["docsUrl", entry.docsUrl],
		] as const) {
			if (url && !isHttpLink(url)) {
				ctx.addIssue({
					code: "custom",
					message: "Links must use HTTP or HTTPS",
					path: [field],
				});
			}
		}
		if (
			(entry.kind === "component" || entry.kind === "component-library") &&
			!isSafeComponentMediaUrl(entry.homepageUrl)
		) {
			ctx.addIssue({
				code: "custom",
				message: "Component library links must use HTTPS",
				path: ["homepageUrl"],
			});
		}
		if (entry.kind !== "component") {
			return;
		}
		if (!entry.parentLibraryId) {
			ctx.addIssue({
				code: "custom",
				message: "Choose a component library",
				path: ["parentLibraryId"],
			});
		}
		if (!(entry.componentSlug && isComponentSlug(entry.componentSlug))) {
			ctx.addIssue({
				code: "custom",
				message: "Use a lowercase, URL-safe component slug",
				path: ["componentSlug"],
			});
		}
		if (!entry.componentPreview) {
			ctx.addIssue({
				code: "custom",
				message: "Add a live demo or preview media",
				path: ["componentPreview"],
			});
		}
	});

export const entryPatchSchema = z
	.object({
		kind: z.enum(CATALOG_ENTRY_KINDS).optional(),
		slug: z.string().min(1).optional(),
		name: z.string().min(1).optional(),
		tagline: z.string().optional(),
		description: z.string().optional(),
		homepageUrl: externalLinkSchema.optional(),
		repoUrl: optionalLinkSchema.optional(),
		docsUrl: optionalLinkSchema.optional(),
		installSnippet: z.string().optional(),
		categories: z.array(z.string()).optional(),
		tags: tagsSchema.optional(),
		pricing: pricingSchema.optional(),
		pricingNotes: z.string().optional(),
		discountCode: z.string().optional(),
		discountValue: z.string().optional(),
		screenshots: z.array(z.string()).optional(),
		ogImage: z.string().optional(),
		body: entryBodySchema.optional(),
		sponsored: z.boolean().optional(),
		featured: z.boolean().optional(),
		status: z.enum(["draft", "published", "archived"]).optional(),
		parentLibraryId: z
			.string()
			.regex(/^[a-f\d]{24}$/i)
			.optional(),
		componentSlug: z.string().optional(),
		componentPreview: componentPreviewSchema.optional(),
	})
	.superRefine((entry, ctx) => {
		for (const [field, url] of [
			["homepageUrl", entry.homepageUrl],
			["repoUrl", entry.repoUrl],
			["docsUrl", entry.docsUrl],
		] as const) {
			if (url && !isHttpLink(url)) {
				ctx.addIssue({
					code: "custom",
					message: "Links must use HTTP or HTTPS",
					path: [field],
				});
			}
		}
	});

function isHttpLink(value: string): boolean {
	try {
		const protocol = new URL(value).protocol;
		return protocol === "http:" || protocol === "https:";
	} catch {
		return false;
	}
}
