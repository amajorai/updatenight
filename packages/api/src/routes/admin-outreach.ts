/**
 * The outreach admin routes (row OR), mounted at /api/admin/outreach and
 * open to admins only. The view lists the queue (with a dry run of the
 * next send day), sends, replies, opt-outs and the log. The kill switch
 * can always be put on; it comes off only when the server says the first
 * send is approved (OUTREACH_SENDING_APPROVED), which waits for Jia Wei.
 */

import {
	isValidSyntax,
	normalizeEmail,
} from "@updatenight/scraper/outreach/address";
import { MAX_IMPORT_ROWS } from "@updatenight/scraper/outreach/csv";
import { importCandidates } from "@updatenight/scraper/outreach/csv-import";
import { runFinder } from "@updatenight/scraper/outreach/finder";
import {
	previewReply,
	type ReplyDeps,
	sendApprovedReply,
} from "@updatenight/scraper/outreach/inbox-reply";
import { resumeSending } from "@updatenight/scraper/outreach/pause-check";
import {
	suppressAddress,
	suppressDomain,
} from "@updatenight/scraper/outreach/suppression";
import { REPLY_IDS } from "@updatenight/scraper/outreach/templates-data";
import { type Context, Hono } from "hono";
import { z } from "zod";
import {
	type OutreachRuntime,
	outreachRuntime,
	readOutreachLists,
} from "../lib/outreach/runtime.ts";
import { buildOverview, type OutreachLists } from "../lib/outreach/service.ts";
import { requireRoleMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";

const DOMAIN_RE =
	/^(?=.{3,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const MAX_CSV_CHARS = 400_000;
const MAX_REPLY_CHARS = 5000;

export interface AdminOutreachDeps {
	audit(
		actorId: string,
		action: string,
		meta: Record<string, unknown>
	): Promise<void>;
	lists(): Promise<{ lists: OutreachLists; queuedTotal: number }>;
	now(): Date;
	runtime(): Promise<OutreachRuntime>;
}

const defaultDeps: AdminOutreachDeps = {
	async audit(actorId, action, meta) {
		const { AuditLog } = await import("@updatenight/db");
		await AuditLog.create({ actorId, action, meta });
	},
	lists: readOutreachLists,
	now: () => new Date(),
	runtime: () => outreachRuntime(),
};

const killSwitchBody = z.object({ engaged: z.boolean() });
const resumeBody = z.object({ note: z.string().trim().min(3).max(500) });
const suppressBody = z.object({
	value: z.string().trim().min(3).max(320),
	reason: z.enum(["manual", "legal", "opt-out"]).default("manual"),
});
const importBody = z.object({ csv: z.string().min(1).max(MAX_CSV_CHARS) });
const replyBody = z.object({
	templateId: z.enum(REPLY_IDS),
	/** The edited text; null or missing sends the template as filled in. */
	body: z.string().trim().min(1).max(MAX_REPLY_CHARS).nullable().default(null),
});

function replyDeps(runtime: OutreachRuntime, now: Date): ReplyDeps {
	return {
		config: runtime.config,
		directory: runtime.directory,
		now,
		provider: runtime.provider,
		store: runtime.store,
	};
}

function actorId(c: Context<AppEnv>): string {
	return (c.get("user") as { id: string }).id;
}

async function body(c: Context<AppEnv>): Promise<unknown> {
	return await c.req.json().catch(() => null);
}

/** The outreach admin routes. One finder pass runs at a time per server. */
export function createAdminOutreach(deps: AdminOutreachDeps = defaultDeps) {
	const route = new Hono<AppEnv>();
	let finderRunning = false;

	route.use("*", requireRoleMiddleware("admin"));

	route.get("/", async (c) => {
		const runtime = await deps.runtime();
		const { lists, queuedTotal } = await deps.lists();
		const overview = await buildOverview({
			config: runtime.config,
			lists,
			now: deps.now(),
			queuedTotal,
			store: runtime.store,
		});
		return c.json({ ...overview, finderRunning });
	});

	route.post("/kill-switch", async (c) => {
		const parsed = killSwitchBody.safeParse(await body(c));
		if (!parsed.success) {
			return c.json(
				{ error: "Say whether the kill switch should be on." },
				400
			);
		}
		const { config, store } = await deps.runtime();
		const engaged = parsed.data.engaged;
		if (!(engaged || config.sendingApproved)) {
			return c.json(
				{
					error:
						"Sending stays off until the first send is approved. The kill switch stays on.",
				},
				409
			);
		}
		const actor = actorId(c);
		await store.updateState({ sendingEnabled: !engaged });
		await store.logEvent(
			engaged ? "kill-switch-on" : "kill-switch-off",
			engaged
				? "kill switch on: nothing is sent"
				: "kill switch off: sending allowed",
			actor
		);
		await deps.audit(
			actor,
			engaged ? "outreach.kill_switch_on" : "outreach.kill_switch_off",
			{}
		);
		return c.json({ ok: true, sendingEnabled: !engaged });
	});

	route.post("/resume", async (c) => {
		const parsed = resumeBody.safeParse(await body(c));
		if (!parsed.success) {
			return c.json({ error: "Write who approved the resume and why." }, 400);
		}
		const { store } = await deps.runtime();
		const state = await store.getState();
		if (!state.paused) {
			return c.json({ error: "Sending is not paused." }, 409);
		}
		const actor = actorId(c);
		await resumeSending(store, {
			actorId: actor,
			note: parsed.data.note,
			now: deps.now(),
		});
		await deps.audit(actor, "outreach.resume", {
			pauseReason: state.pauseReason,
			note: parsed.data.note,
		});
		return c.json({ ok: true });
	});

	route.post("/suppress", async (c) => {
		const parsed = suppressBody.safeParse(await body(c));
		if (!parsed.success) {
			return c.json({ error: "Enter an address or a domain." }, 400);
		}
		const { store } = await deps.runtime();
		const actor = actorId(c);
		const value = parsed.data.value.toLowerCase();
		if (value.includes("@")) {
			const email = normalizeEmail(value);
			if (!isValidSyntax(email)) {
				return c.json({ error: "That is not a valid address." }, 400);
			}
			await suppressAddress(store, {
				by: actor,
				email,
				reason: parsed.data.reason,
				withDomain: false,
			});
			await deps.audit(actor, "outreach.suppress_address", {
				reason: parsed.data.reason,
			});
			return c.json({ ok: true, kind: "address" });
		}
		if (!DOMAIN_RE.test(value)) {
			return c.json({ error: "That is not a valid domain." }, 400);
		}
		await suppressDomain(store, {
			by: actor,
			domain: value,
			reason: parsed.data.reason,
		});
		await deps.audit(actor, "outreach.suppress_domain", {
			domain: value,
			reason: parsed.data.reason,
		});
		return c.json({ ok: true, kind: "domain" });
	});

	route.post("/import", async (c) => {
		const parsed = importBody.safeParse(await body(c));
		if (!parsed.success) {
			return c.json({ error: "Paste or upload a CSV file." }, 400);
		}
		const runtime = await deps.runtime();
		const actor = actorId(c);
		try {
			const report = await importCandidates(
				{
					actorId: actor,
					config: runtime.config,
					directory: runtime.directory,
					now: deps.now(),
					pages: runtime.pages,
					state: await runtime.store.getState(),
					store: runtime.store,
				},
				parsed.data.csv
			);
			await deps.audit(actor, "outreach.import", {
				queued: report.queued,
				rejected: report.rejected,
			});
			return c.json(report);
		} catch (error) {
			const message = error instanceof Error ? error.message : "Import failed";
			return c.json(
				{
					error: message.includes("rows")
						? `Import at most ${MAX_IMPORT_ROWS} rows at a time.`
						: "The CSV could not be read.",
				},
				400
			);
		}
	});

	route.post("/finder", async (c) => {
		if (finderRunning) {
			return c.json({ error: "The finder is already running." }, 409);
		}
		const runtime = await deps.runtime();
		const actor = actorId(c);
		const state = await runtime.store.getState();
		finderRunning = true;
		// It reads up to 15 sites politely, which takes minutes: it runs in the
		// background and writes its result to the log.
		runFinder(
			{
				config: runtime.config,
				directory: runtime.directory,
				now: deps.now(),
				pages: runtime.pages,
				source: runtime.finderSource,
				state,
				store: runtime.store,
			},
			state.finderCursor
		)
			.then((result) =>
				runtime.store.updateState({ finderCursor: result.cursor })
			)
			.catch((error: unknown) =>
				runtime.store.logEvent(
					"finder-failed",
					error instanceof Error
						? error.message.slice(0, 200)
						: "finder failed",
					actor
				)
			)
			.finally(() => {
				finderRunning = false;
			});
		await deps.audit(actor, "outreach.finder", {});
		return c.json({ ok: true, started: true }, 202);
	});

	// GTM's approved replies (R1 to R6): the filled-in text, then the send.
	route.post("/replies/:id/preview", async (c) => {
		const parsed = replyBody.safeParse(await body(c));
		if (!parsed.success) {
			return c.json({ error: "Pick one of the approved replies." }, 400);
		}
		const runtime = await deps.runtime();
		const preview = await previewReply(replyDeps(runtime, deps.now()), {
			replyId: c.req.param("id"),
			templateId: parsed.data.templateId,
		});
		if (!preview.ok) {
			return c.json({ error: preview.reason }, 409);
		}
		return c.json({ subject: preview.subject, body: preview.body });
	});

	route.post("/replies/:id/send", async (c) => {
		const parsed = replyBody.safeParse(await body(c));
		if (!parsed.success) {
			return c.json({ error: "Pick one of the approved replies." }, 400);
		}
		const runtime = await deps.runtime();
		const actor = actorId(c);
		const result = await sendApprovedReply(replyDeps(runtime, deps.now()), {
			actorId: actor,
			body: parsed.data.body,
			replyId: c.req.param("id"),
			templateId: parsed.data.templateId,
		});
		if (!result.ok) {
			return c.json({ error: result.reason }, 409);
		}
		await deps.audit(actor, "outreach.reply_sent", {
			replyId: c.req.param("id"),
			templateId: parsed.data.templateId,
		});
		return c.json({ ok: true });
	});

	route.post("/replies/:id/handled", async (c) => {
		const { store } = await deps.runtime();
		const reply = await store.getReply(c.req.param("id"));
		if (!reply) {
			return c.json({ error: "Reply not found." }, 404);
		}
		const actor = actorId(c);
		await store.updateReply(reply.id, { handled: true, handledBy: actor });
		await store.logEvent(
			"reply-handled",
			`${reply.fromMasked}: ${reply.category}`,
			actor
		);
		return c.json({ ok: true });
	});

	return route;
}

export const adminOutreach = createAdminOutreach();
