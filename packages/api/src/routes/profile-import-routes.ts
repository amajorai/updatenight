import { zValidator } from "@hono/zod-validator";
import {
	IMPORT_MAX_LINKS,
	type ProfileImportStatus,
	RESUME_MAX_BYTES,
} from "@updatenight/types/profile-import";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { createMiddleware } from "hono/factory";
import { z } from "zod";
import {
	GITHUB_USERNAME,
	GithubImportError,
	importLinkedGithub,
	importTypedGithub,
} from "../lib/profile-import/github.ts";
import { importLinks } from "../lib/profile-import/links.ts";
import {
	ResumeFileError,
	resumeText,
} from "../lib/profile-import/resume-file.ts";
import { resumeSuggestions } from "../lib/profile-import/resume-text.ts";
import { webAddress } from "../lib/profile-import/suggestions.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";
import { overWriteBudget, TOO_MANY_WRITES } from "./community-write-budget.ts";
import { profileImportProjectRoutes } from "./profile-import-projects.ts";

// Suggestions for the signed-in member's own profile, from GitHub, links or a
// resume. Mounted at "/" by community.ts. Nothing read here is saved: the
// member picks what they want, and fields go through PUT /profile/self and
// projects through POST /profile/import/projects.
const profileImport = new Hono<AppEnv>();
profileImport.route("/", profileImportProjectRoutes);

const PATH = "/profile/import";
/** The form around the file: the boundary, the field name and the file name. */
const FORM_BYTES = 16 * 1024;

/** Off unless the switch is exactly "true" (packages/env/src/server.ts). */
function resumeImportOn(): boolean {
	return process.env.RESUME_IMPORT_ENABLED === "true";
}

// The answers hold personal text, so no cache may keep them.
const noStore = createMiddleware<AppEnv>(async (c, next) => {
	c.header("Cache-Control", "private, no-store");
	await next();
});

/** One import of the member's hourly budget, charged before any work. */
const withinBudget = createMiddleware<AppEnv>(async (c, next) => {
	const user = c.get("user");
	if (!user) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	if (await overWriteBudget("import", user.id)) {
		return c.json(TOO_MANY_WRITES, 429);
	}
	await next();
});

/** The GitHub account the member signs in with, by its number. */
async function linkedGithubId(userId: string): Promise<string | null> {
	const { auth } = await import("@updatenight/auth");
	const { internalAdapter } = await auth.$context;
	const accounts = await internalAdapter.findAccounts(userId);
	return (
		accounts.find((account) => account.providerId === "github")?.accountId ??
		null
	);
}

profileImport.get(PATH, noStore, requireUserMiddleware(), async (c) => {
	const user = c.get("user");
	if (!user) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	const status: ProfileImportStatus = {
		github: { linked: Boolean(await linkedGithubId(user.id)) },
		resume: resumeImportOn(),
	};
	return c.json(status);
});

// With a user name: that public profile's text. Without: the member's own
// linked account, with its public repositories.
profileImport.post(
	`${PATH}/github`,
	noStore,
	requireUserMiddleware(),
	zValidator(
		"json",
		z.object({ username: z.string().trim().regex(GITHUB_USERNAME).optional() })
	),
	withinBudget,
	async (c) => {
		const user = c.get("user");
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		const { username } = c.req.valid("json");
		try {
			if (username) {
				return c.json(await importTypedGithub(username));
			}
			const accountId = await linkedGithubId(user.id);
			if (!accountId) {
				return c.json(
					{ error: "Connect GitHub on your account page first." },
					409
				);
			}
			return c.json(await importLinkedGithub(accountId));
		} catch (error) {
			if (error instanceof GithubImportError) {
				return c.json({ error: error.message }, error.status);
			}
			throw error;
		}
	}
);

const linksSchema = z.object({
	links: z
		.array(
			z
				.string()
				.trim()
				.max(2048)
				.transform((value, context) => {
					const address = webAddress(value);
					if (!address) {
						context.addIssue({ code: "custom", message: "Not a web address" });
						return z.NEVER;
					}
					return address;
				})
		)
		.min(1)
		.max(IMPORT_MAX_LINKS),
});

profileImport.post(
	`${PATH}/links`,
	noStore,
	requireUserMiddleware(),
	zValidator("json", linksSchema),
	withinBudget,
	async (c) => c.json(await importLinks(c.req.valid("json").links))
);

const TOO_LARGE = { error: "Use a file of up to 2 MB." } as const;

profileImport.post(
	`${PATH}/resume`,
	noStore,
	requireUserMiddleware(),
	async (c, next) => {
		if (!resumeImportOn()) {
			return c.json({ error: "Not found" }, 404);
		}
		await next();
	},
	bodyLimit({
		maxSize: RESUME_MAX_BYTES + FORM_BYTES,
		onError: (c) => c.json(TOO_LARGE, 413),
	}),
	withinBudget,
	async (c) => {
		const { file } = await c.req
			.parseBody()
			.catch((): Record<string, unknown> => ({}));
		if (!(file instanceof File) || file.size === 0) {
			return c.json({ error: "Choose a file first." }, 400);
		}
		if (file.size > RESUME_MAX_BYTES) {
			return c.json(TOO_LARGE, 413);
		}
		try {
			const text = await resumeText(new Uint8Array(await file.arrayBuffer()));
			return c.json(resumeSuggestions(text));
		} catch (error) {
			if (error instanceof ResumeFileError) {
				return c.json({ error: error.message }, error.status);
			}
			throw error;
		}
	}
);

export { profileImport as profileImportRoutes };
