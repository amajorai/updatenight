import { zValidator } from "@hono/zod-validator";
import type { ShowcaseProjectRecord } from "@updatenight/db";
import {
	IMPORT_MAX_PROJECTS,
	type ImportedProjectState,
	type ImportProjectsResult,
} from "@updatenight/types/profile-import";
import { Hono } from "hono";
import { z } from "zod";
import { projectInputSchema } from "../lib/community-schemas.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";
import { publicProfileOf } from "./community-visibility.ts";
import { overWriteBudget } from "./community-write-budget.ts";

// Adds the projects a member picked from an import, in one request, so it
// finishes when the page is closed. Mounted by profile-import-routes.ts. A
// project the member already has is left alone, so a repeat adds nothing twice.
const importProjects = new Hono<AppEnv>();

type ProjectLinks = Pick<
	ShowcaseProjectRecord,
	"demoUrl" | "sourceUrl" | "title"
>;

const WWW = /^www\./;
const END_SLASHES = /\/+$/;

/** One spelling of a link, without its scheme, "www." and last slash. */
function linkKey(address: string): string {
	if (!URL.canParse(address)) {
		return address;
	}
	const { host, pathname, search } = new URL(address);
	const place = `${host.replace(WWW, "")}${pathname.replace(END_SLASHES, "")}`;
	return `${place}${search}`.toLowerCase();
}

/**
 * What tells a project apart: its name and its source link. The live link
 * counts only without a source, since many repositories name one same site.
 */
function projectKeys({ demoUrl, sourceUrl, title }: ProjectLinks): string[] {
	const link = sourceUrl || demoUrl;
	return [
		`title ${title.trim().toLowerCase()}`,
		...(link ? [`link ${linkKey(link)}`] : []),
	];
}

importProjects.post(
	"/profile/import/projects",
	requireUserMiddleware(),
	zValidator(
		"json",
		z.object({
			projects: z.array(projectInputSchema).min(1).max(IMPORT_MAX_PROJECTS),
		})
	),
	async (c) => {
		const user = c.get("user");
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		const profile = await publicProfileOf(user.id);
		if (!profile) {
			return c.json(
				{ error: "Create a public profile before adding work." },
				409
			);
		}

		const { ShowcaseProject } = await import("@updatenight/db");
		const owned = await ShowcaseProject.find({ ownerId: user.id })
			.select("title sourceUrl demoUrl")
			.lean<ProjectLinks[]>();
		const known = new Set(owned.flatMap(projectKeys));
		const states: ImportedProjectState[] = [];
		let budgetLeft = true;
		for (const project of c.req.valid("json").projects) {
			const keys = projectKeys(project);
			if (keys.some((key) => known.has(key))) {
				states.push("existing");
				continue;
			}
			// One after the other: each takes its place in the same budget as a
			// project added by hand.
			budgetLeft = budgetLeft && !(await overWriteBudget("project", user.id));
			if (!budgetLeft) {
				states.push("later");
				continue;
			}
			await ShowcaseProject.create({
				...project,
				ownerId: user.id,
				ownerHandle: profile.handle,
				ownerName: profile.displayName,
			});
			for (const key of keys) {
				known.add(key);
			}
			states.push("added");
		}
		return c.json({ states } satisfies ImportProjectsResult);
	}
);

export { importProjects as profileImportProjectRoutes };
